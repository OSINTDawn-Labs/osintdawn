import { parseWikilinks } from '../../../shared/wikilinks.mjs';

const TYPED_COLLECTIONS = {
  entity: 'entities',
  case: 'cases',
  evidence: 'evidence',
  source: 'sources',
  claim: 'claims',
};

/**
 * Knowledge base notes with versioned content and a materialized link index.
 * Links are re-indexed on every content or title change so backlinks never go
 * stale, and incoming links are re-resolved when a note is renamed or removed.
 */
export class NotesService {
  constructor({ store, audit = null }) {
    this.store = store;
    this.audit = audit;
  }

  _resolveTx(tx, link) {
    if (link.type === 'note') {
      if (link.targetId) return tx.get('notes', link.targetId) ? { type: 'note', id: link.targetId } : { type: 'unknown', id: null };
      const exact = tx.list('notes', { filter: { title: link.target }, limit: 1 }).items[0];
      if (exact) return { type: 'note', id: exact.id };
      const lower = link.target.toLowerCase();
      const ci = tx.list('notes', { limit: 1000 }).items.find((n) => n.title.toLowerCase() === lower);
      return ci ? { type: 'note', id: ci.id } : { type: 'unknown', id: null };
    }
    const collection = TYPED_COLLECTIONS[link.type];
    if (!collection || !link.targetId) return { type: 'unknown', id: null };
    return tx.get(collection, link.targetId) ? { type: link.type, id: link.targetId } : { type: 'unknown', id: null };
  }

  _indexLinksTx(tx, note) {
    for (const link of tx.list('note_links', { filter: { fromNoteId: note.id }, limit: 1000 }).items) {
      tx.remove('note_links', link.id);
    }
    for (const link of parseWikilinks(note.content ?? '')) {
      const resolved = this._resolveTx(tx, link);
      tx.insert('note_links', {
        fromNoteId: note.id,
        targetRaw: link.raw,
        targetType: resolved.type,
        targetId: resolved.id,
        alias: link.alias,
        heading: link.heading,
      });
    }
  }

  _reindexIncomingTx(tx, oldNote) {
    const incoming = tx.list('note_links', { filter: { targetId: oldNote.id }, limit: 1000 }).items;
    for (const fromId of new Set(incoming.map((l) => l.fromNoteId))) {
      if (fromId === oldNote.id) continue;
      const other = tx.get('notes', fromId);
      if (other) this._indexLinksTx(tx, other);
    }
  }

  create(input) {
    return this.store.transaction((tx) => {
      const note = tx.insert('notes', {
        tags: [],
        content: '',
        ...input,
      });
      this._indexLinksTx(tx, note);
      this.audit?.append({ action: 'notes.created', objectCollection: 'notes', objectId: note.id }, { tx });
      return note;
    });
  }

  get(id) {
    return this.store.get('notes', id);
  }

  list(opts = {}) {
    return this.store.list('notes', opts);
  }

  update(id, patch, { expectedVersion } = {}) {
    const before = this.store.get('notes', id);
    if (!before) return this.store.update('notes', id, patch, { expectedVersion }); // throws NOT_FOUND
    return this.store.transaction((tx) => {
      if (patch.content !== undefined && patch.content !== before.content) {
        tx.insert('note_versions', {
          noteId: id,
          content: before.content,
          title: before.title,
          reason: 'update',
        });
      }
      const updated = tx.update('notes', id, patch, { expectedVersion });
      this._indexLinksTx(tx, updated);
      if (patch.title !== undefined && patch.title !== before.title) this._reindexIncomingTx(tx, before);
      this.audit?.append({ action: 'notes.updated', objectCollection: 'notes', objectId: id }, { tx });
      return updated;
    });
  }

  remove(id) {
    return this.store.transaction((tx) => {
      const note = tx.get('notes', id);
      if (!note) {
        const err = new Error('Nota não encontrada.');
        err.code = 'NOT_FOUND';
        throw err;
      }
      this._reindexIncomingTx(tx, note);
      for (const link of tx.list('note_links', { filter: { fromNoteId: id }, limit: 1000 }).items) tx.remove('note_links', link.id);
      for (const v of tx.list('note_versions', { filter: { noteId: id }, limit: 1000 }).items) tx.remove('note_versions', v.id);
      tx.remove('notes', id);
      this.audit?.append({ action: 'notes.deleted', objectCollection: 'notes', objectId: id }, { tx });
      return true;
    });
  }

  versions(noteId) {
    return this.store.list('note_versions', { filter: { noteId }, sort: { field: 'createdAt', dir: 'desc' }, limit: 1000 });
  }

  backlinks(noteId) {
    const seen = new Set();
    const out = [];
    for (const link of this.store.list('note_links', { filter: { targetId: noteId }, limit: 1000 }).items) {
      if (link.targetType !== 'note' || link.fromNoteId === noteId || seen.has(link.fromNoteId)) continue;
      seen.add(link.fromNoteId);
      out.push({
        noteId: link.fromNoteId,
        noteTitle: this.store.get('notes', link.fromNoteId)?.title ?? '(nota removida)',
        alias: link.alias,
        heading: link.heading,
      });
    }
    return out;
  }

  _targetExists(link) {
    if (!link.targetId) return false;
    if (link.targetType === 'note') return this.store.has('notes', link.targetId);
    const collection = TYPED_COLLECTIONS[link.targetType];
    return collection ? this.store.has(collection, link.targetId) : false;
  }

  brokenLinks() {
    return this.store
      .list('note_links', { limit: 1000 })
      .items.filter((link) => link.targetType === 'unknown' || !this._targetExists(link))
      .map((link) => ({
        noteId: link.fromNoteId,
        noteTitle: this.store.get('notes', link.fromNoteId)?.title ?? '(nota removida)',
        targetRaw: link.targetRaw,
      }));
  }

  graph() {
    const notes = this.store.list('notes', { limit: 1000 }).items;
    const nodes = notes.map((n) => ({ id: n.id, title: n.title, resolved: true }));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = [];
    for (const link of this.store.list('note_links', { limit: 1000 }).items) {
      if (link.targetId && this._targetExists(link)) {
        if (!nodeIds.has(link.targetId)) {
          nodes.push({ id: link.targetId, title: `${link.targetType}: ${link.targetRaw}`, resolved: true, external: link.targetType !== 'note' });
          nodeIds.add(link.targetId);
        }
        edges.push({ from: link.fromNoteId, to: link.targetId, type: link.targetType });
      } else {
        const key = `unresolved:${link.targetRaw}`;
        if (!nodeIds.has(key)) {
          nodes.push({ id: key, title: link.targetRaw, resolved: false });
          nodeIds.add(key);
        }
        edges.push({ from: link.fromNoteId, to: key, type: 'unresolved' });
      }
    }
    return { nodes, edges };
  }

  tagIndex() {
    const counts = new Map();
    for (const note of this.store.list('notes', { limit: 1000 }).items) {
      for (const tag of new Set(note.tags ?? [])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
  }

  orphans() {
    const linked = new Set();
    for (const link of this.store.list('note_links', { limit: 1000 }).items) {
      linked.add(link.fromNoteId);
      if (link.targetType === 'note' && link.targetId) linked.add(link.targetId);
    }
    return this.store.list('notes', { limit: 1000 }).items.filter((n) => !linked.has(n.id));
  }
}
