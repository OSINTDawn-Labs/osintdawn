/**
 * Local full-text search over the workspace store.
 *
 * The index is an in-memory inverted index rebuilt from persisted documents,
 * with accent-folded tokenization for Portuguese. Nothing leaves the machine.
 * Query language: terms (AND by default), quoted phrases, OR groups, negation
 * with `-term` or `NOT`, prefix with `term*`, and filters such as
 * `type:cases`, `status:active`, `case:<uuid>`, `tag:osint`, `hash:<sha256>`.
 */

const INDEXED_FIELDS = {
  cases: ['title', 'description', 'question', 'code'],
  sources: ['title', 'author', 'publisher', 'institution', 'notes'],
  evidence: ['title', 'originalName', 'mime', 'notes'],
  entities: ['name', 'description'],
  notes: ['title', 'content'],
  claims: ['text', 'notes'],
  hypotheses: ['title', 'description'],
  events: ['title', 'description', 'place'],
  tasks: ['title', 'description'],
  reports: ['title'],
  relationships: ['kind', 'description'],
  mindmaps: ['title'],
  whiteboards: ['title'],
  datasets: ['title', 'originalName'],
};

const TYPE_ALIASES = {
  case: 'cases', cases: 'cases', note: 'notes', notes: 'notes', source: 'sources', sources: 'sources',
  evidence: 'evidence', entity: 'entities', entities: 'entities', claim: 'claims', claims: 'claims',
  hypothesis: 'hypotheses', hypotheses: 'hypotheses', event: 'events', events: 'events',
  task: 'tasks', tasks: 'tasks', report: 'reports', reports: 'reports',
  relationship: 'relationships', mindmap: 'mindmaps', whiteboard: 'whiteboards', dataset: 'datasets',
};

const FILTER_FIELDS = new Set(['type', 'status', 'tag', 'case', 'entity', 'source', 'hash', 'date']);

const DATE_FIELDS = ['createdAt', 'updatedAt', 'startAt', 'endAt', 'openedAt', 'publishedAt', 'acquiredAt', 'dueAt'];

export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Normalized text plus a map from normalized index to original index. */
function normalizeWithMap(text) {
  const original = String(text ?? '');
  let norm = '';
  const map = [];
  for (let i = 0; i < original.length; i++) {
    const decomposed = original[i].normalize('NFD');
    for (const part of decomposed) {
      if (/[\u0300-\u036f]/.test(part)) continue;
      const lower = part.toLowerCase();
      if (/[a-z0-9]/.test(lower)) {
        norm += lower;
        map.push(i);
      } else {
        norm += ' ';
        map.push(i);
      }
    }
  }
  return { norm, map };
}

export function tokenize(text) {
  return normalizeWithMap(text)
    .norm.split(/\s+/)
    .filter((t) => t.length >= 2);
}

function parseQuery(input) {
  const tokens = [];
  const normTokens = (raw) => normalizeWithMap(raw).norm.split(/\s+/).filter(Boolean);
  const re = /"([^"]*)"|(\S+)/g;
  let m;
  while ((m = re.exec(String(input ?? '')))) {
    if (m[1] !== undefined) {
      const value = normTokens(m[1]).join(' ');
      if (value) tokens.push({ kind: 'phrase', value });
      continue;
    }
    let raw = m[2];
    let negated = false;
    if (raw.startsWith('-') && raw.length > 1) {
      negated = true;
      raw = raw.slice(1);
    }
    const upper = raw.toUpperCase();
    if (upper === 'OR' || upper === 'AND') {
      tokens.push({ kind: upper.toLowerCase() });
      continue;
    }
    if (upper === 'NOT') {
      tokens.push({ kind: 'not' });
      continue;
    }
    const colon = raw.indexOf(':');
    if (colon > 0) {
      const field = raw.slice(0, colon).toLowerCase();
      const value = raw.slice(colon + 1);
      if (FILTER_FIELDS.has(field) && value) {
        tokens.push({ kind: 'filter', field, value });
        continue;
      }
    }
    if (raw.endsWith('*') && raw.length > 2) {
      const parts = normTokens(raw.slice(0, -1));
      if (parts.length) tokens.push({ kind: 'prefix', value: parts[parts.length - 1], negated });
      continue;
    }
    for (const part of normTokens(raw)) {
      tokens.push({ kind: 'term', value: part, negated });
    }
  }

  const filters = [];
  const groups = [[]];
  let pendingNot = false;
  for (const token of tokens) {
    if (token.kind === 'filter') {
      filters.push({ field: token.field, value: token.value });
      continue;
    }
    if (token.kind === 'or') {
      if (groups[groups.length - 1].length) groups.push([]);
      continue;
    }
    if (token.kind === 'and') continue;
    if (token.kind === 'not') {
      pendingNot = !pendingNot;
      continue;
    }
    groups[groups.length - 1].push({ kind: token.kind, value: token.value, negated: pendingNot !== !!token.negated });
    pendingNot = false;
  }
  return { filters, groups: groups.filter((g) => g.length) };
}

export class SearchService {
  constructor({ store }) {
    this.store = store;
    this.docs = new Map();
    this.index = new Map();
    this.tagObjects = new Map();
  }

  rebuild() {
    this.docs = new Map();
    this.index = new Map();
    this.tagObjects = new Map();
    for (const [collection, fields] of Object.entries(INDEXED_FIELDS)) {
      if (!this.store.schemas[collection]) continue;
      for (const doc of this.store.list(collection, { limit: 1000 }).items) {
        const title = String(doc.title ?? doc.name ?? doc.text ?? doc.kind ?? doc.id);
        const text = fields.map((f) => doc[f]).filter((v) => typeof v === 'string').join('\n');
        const { norm } = normalizeWithMap(`${title}\n${text}`);
        const key = `${collection}:${doc.id}`;
        this.docs.set(key, { key, collection, id: doc.id, title, text: `${title}\n${text}`, norm, doc });
        for (const token of norm.split(/\s+/).filter((t) => t.length >= 2)) {
          let postings = this.index.get(token);
          if (!postings) {
            postings = new Map();
            this.index.set(token, postings);
          }
          postings.set(key, (postings.get(key) ?? 0) + 1);
        }
      }
    }
    for (const entry of this.store.list('object_tags', { limit: 1000 }).items) {
      const tag = this.store.get('tags', entry.tagId);
      if (!tag) continue;
      this._addTag(tag.name, `${entry.objectCollection}:${entry.objectId}`);
    }
    for (const note of this.store.list('notes', { limit: 1000 }).items) {
      for (const tag of note.tags ?? []) this._addTag(tag, `notes:${note.id}`);
    }
  }

  _addTag(name, key) {
    let set = this.tagObjects.get(name);
    if (!set) {
      set = new Set();
      this.tagObjects.set(name, set);
    }
    set.add(key);
  }

  _termKeys({ kind, value }) {
    if (kind === 'prefix') {
      const keys = new Set();
      for (const [token, postings] of this.index) {
        if (token.startsWith(value)) for (const key of postings.keys()) keys.add(key);
      }
      return keys;
    }
    if (kind === 'phrase') {
      const keys = new Set();
      for (const [key, doc] of this.docs) if (doc.norm.includes(value)) keys.add(key);
      return keys;
    }
    return new Set(this.index.get(value)?.keys() ?? []);
  }

  _count(doc, { kind, value }) {
    if (kind === 'phrase') {
      let count = 0;
      let idx = doc.norm.indexOf(value);
      while (idx !== -1) {
        count += 1;
        idx = doc.norm.indexOf(value, idx + value.length);
      }
      return count;
    }
    if (kind === 'prefix') {
      let count = 0;
      for (const [token, postings] of this.index) {
        if (token.startsWith(value)) count += postings.get(doc.key) ?? 0;
      }
      return count;
    }
    return this.index.get(value)?.get(doc.key) ?? 0;
  }

  _filtersMatch(doc, filters) {
    for (const { field, value } of filters) {
      if (field === 'type') {
        if (TYPE_ALIASES[value.toLowerCase()] !== doc.collection) return false;
      } else if (field === 'status') {
        if (doc.doc.status !== value) return false;
      } else if (field === 'tag') {
        if (!this.tagObjects.get(value)?.has(`${doc.collection}:${doc.id}`)) return false;
      } else if (field === 'case') {
        const hit = doc.doc.caseIds?.includes(value) || (doc.collection === 'cases' && doc.id === value);
        if (!hit) return false;
      } else if (field === 'entity') {
        const hit = doc.doc.entityIds?.includes(value) || doc.doc.fromId === value || doc.doc.toId === value;
        if (!hit) return false;
      } else if (field === 'source') {
        const hit = doc.doc.sourceId === value || doc.doc.sourceIds?.includes(value);
        if (!hit) return false;
      } else if (field === 'hash') {
        if (doc.doc.storedSha256 !== value) return false;
      } else if (field === 'date') {
        if (!DATE_FIELDS.some((f) => typeof doc.doc[f] === 'string' && doc.doc[f].startsWith(value))) return false;
      } else {
        return false;
      }
    }
    return true;
  }

  query(input, { limit = 100 } = {}) {
    const { filters, groups } = parseQuery(input);
    if (!groups.length && !filters.length) return { results: [], total: 0, took: 0 };
    const started = Date.now();
    const positive = groups.flat().filter((t) => !t.negated);
    let candidates = null;
    if (positive.length) {
      candidates = new Set();
      for (const term of positive) {
        for (const key of this._termKeys(term)) candidates.add(key);
      }
    }
    const results = [];
    for (const [key, doc] of this.docs) {
      if (candidates && !candidates.has(key)) continue;
      if (!this._filtersMatch(doc, filters)) continue;
      if (groups.length && !groups.some((group) => group.every((t) => (t.negated ? this._count(doc, t) === 0 : this._count(doc, t) > 0)))) continue;
      let score = 0;
      const titleNorm = normalizeText(doc.title);
      for (const term of positive) {
        const count = this._count(doc, term);
        score += count;
        if (titleNorm.includes(term.value)) score += 3;
      }
      results.push({
        collection: doc.collection,
        id: doc.id,
        title: doc.title,
        score,
        snippet: makeSnippet(doc.text, positive.map((t) => t.value)),
      });
    }
    results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'pt-BR'));
    return { results: results.slice(0, limit), total: results.length, took: Date.now() - started };
  }

  stats() {
    return { documents: this.docs.size, tokens: this.index.size };
  }
}

function makeSnippet(text, terms, { radius = 90 } = {}) {
  if (!text) return '';
  const { norm, map } = normalizeWithMap(text);
  let hit = -1;
  for (const term of terms) {
    const idx = norm.indexOf(term);
    if (idx !== -1 && (hit === -1 || idx < hit)) hit = idx;
  }
  if (hit === -1) return text.slice(0, 160).replace(/\s+/g, ' ').trim();
  const original = map[hit] ?? 0;
  const start = Math.max(0, original - radius);
  const end = Math.min(text.length, original + radius + 60);
  const body = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${body}${end < text.length ? '…' : ''}`;
}
