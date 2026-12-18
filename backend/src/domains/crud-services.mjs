import { AppError } from '../core/errors.mjs';
import { NotesService } from './notes-service.mjs';

const LINKABLE_COLLECTIONS = new Set([
  'entities', 'cases', 'sources', 'evidence', 'events', 'notes', 'claims',
  'hypotheses', 'datasets', 'reports', 'mindmaps', 'whiteboards', 'relationships',
]);

/**
 * Audited CRUD over one collection. Every mutation is a single store
 * transaction that also appends its audit event, so a write and its trail
 * either both persist or neither does.
 */
export class DomainService {
  constructor({ store, audit = null, collection }) {
    this.store = store;
    this.audit = audit;
    this.collection = collection;
    this.archivable = Boolean(store.schemas[collection]?.fields?.archivedAt);
  }

  create(data) {
    return this.store.transaction((tx) => {
      const doc = tx.insert(this.collection, data);
      this.audit?.append({ action: `${this.collection}.created`, objectCollection: this.collection, objectId: doc.id }, { tx });
      return doc;
    });
  }

  get(id) {
    return this.store.get(this.collection, id);
  }

  list({ includeArchived = false, filter = undefined, ...opts } = {}) {
    let merged = filter ? { ...filter } : undefined;
    if (this.archivable && !includeArchived && !(merged && 'archivedAt' in merged)) {
      merged = { ...(merged ?? {}), archivedAt: { $exists: false } };
    }
    return this.store.list(this.collection, { ...opts, filter: merged });
  }

  update(id, patch, options = {}) {
    return this.store.transaction((tx) => {
      const doc = tx.update(this.collection, id, patch, options);
      this.audit?.append({ action: `${this.collection}.updated`, objectCollection: this.collection, objectId: id }, { tx });
      return doc;
    });
  }

  archive(id) {
    if (!this.archivable) throw new AppError('VALIDATION', `${this.collection} não suporta arquivamento.`);
    return this.store.transaction((tx) => {
      const doc = tx.update(this.collection, id, { archivedAt: new Date().toISOString() });
      this.audit?.append({ action: `${this.collection}.archived`, objectCollection: this.collection, objectId: id }, { tx });
      return doc;
    });
  }

  restore(id) {
    return this.store.transaction((tx) => {
      const doc = tx.update(this.collection, id, { archivedAt: null });
      this.audit?.append({ action: `${this.collection}.restored`, objectCollection: this.collection, objectId: id }, { tx });
      return doc;
    });
  }

  delete(id) {
    return this.store.transaction((tx) => {
      tx.remove(this.collection, id);
      this.audit?.append({ action: `${this.collection}.deleted`, objectCollection: this.collection, objectId: id }, { tx });
      return true;
    });
  }
}

export class CasesService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'cases' });
  }

  summary(id) {
    if (!this.get(id)) throw new AppError('NOT_FOUND', 'Caso não encontrado.', { status: 404 });
    const count = (collection) => this.store.list(collection, { filter: { caseIds: { $contains: id } }, limit: 1000 }).total;
    return {
      id,
      sources: count('sources'),
      evidence: count('evidence'),
      entities: count('entities'),
      notes: count('notes'),
      claims: count('claims'),
      hypotheses: count('hypotheses'),
      events: count('events'),
      tasks: count('tasks'),
      relationships: count('relationships'),
      reports: count('reports'),
      datasets: count('datasets'),
    };
  }
}

export class RelationshipsService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'relationships' });
  }

  _validateEndpoints(data) {
    for (const side of ['from', 'to']) {
      const collection = data[`${side}Collection`];
      const id = data[`${side}Id`];
      if (collection && !LINKABLE_COLLECTIONS.has(collection)) {
        throw new AppError('VALIDATION', `Coleção de origem/destino inválida: ${collection}`);
      }
      if (collection && id && !this.store.has(collection, id)) {
        throw new AppError('REF_NOT_FOUND', `Objeto relacionado inexistente: ${collection}/${id}.`, { status: 409 });
      }
    }
  }

  create(data) {
    this._validateEndpoints(data);
    return super.create(data);
  }

  update(id, patch, options = {}) {
    const current = this.get(id);
    if (!current) throw new AppError('NOT_FOUND', 'Relação não encontrada.', { status: 404 });
    this._validateEndpoints({ ...current, ...patch });
    return super.update(id, patch, options);
  }
}

export class ClaimsService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'claims' });
  }

  evidenceMatrix(claimId) {
    const claim = this.get(claimId);
    if (!claim) throw new AppError('NOT_FOUND', 'Afirmação não encontrada.', { status: 404 });
    const links = this.store.list('claim_evidence', { filter: { claimId }, limit: 1000 }).items.map((link) => {
      const evidence = this.store.get('evidence', link.evidenceId);
      return {
        ...link,
        evidenceTitle: evidence?.title ?? '(evidência removida)',
        evidenceSha: evidence?.storedSha256 ?? null,
        evidenceMime: evidence?.mime ?? null,
      };
    });
    const counts = {};
    for (const link of links) counts[link.stance] = (counts[link.stance] ?? 0) + 1;
    return { claim, links, counts };
  }
}

export class HypothesesService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'hypotheses' });
  }

  ach(caseId = null) {
    const filter = caseId ? { caseIds: { $contains: caseId } } : undefined;
    const hypotheses = this.store
      .list('hypotheses', { filter, limit: 1000 })
      .items.filter((h) => h.status !== 'merged' && h.archivedAt == null);
    const evidenceIds = new Set();
    const cells = {};
    for (const hypothesis of hypotheses) {
      cells[hypothesis.id] = {};
      for (const link of this.store.list('hypothesis_evidence', { filter: { hypothesisId: hypothesis.id }, limit: 1000 }).items) {
        evidenceIds.add(link.evidenceId);
        cells[hypothesis.id][link.evidenceId] = {
          stance: link.stance,
          weight: link.weight,
          justification: link.justification,
        };
      }
    }
    const evidence = [...evidenceIds].map((id) => this.store.get('evidence', id)).filter(Boolean);
    const summary = {};
    for (const hypothesis of hypotheses) {
      const values = Object.values(cells[hypothesis.id]);
      summary[hypothesis.id] = {
        favors: values.filter((v) => v.stance === 'favors').length,
        against: values.filter((v) => v.stance === 'against').length,
        neutral: values.filter((v) => v.stance === 'neutral').length,
        not_applicable: values.filter((v) => v.stance === 'not_applicable').length,
      };
    }
    return { hypotheses, evidence, cells, summary };
  }
}

export class EventsService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'events' });
  }

  timeline({ caseId = null, limit = 500 } = {}) {
    const filter = caseId ? { caseIds: { $contains: caseId } } : undefined;
    return this.store.list('events', { filter, sort: { field: 'startAt', dir: 'asc' }, limit });
  }
}

export class TasksService extends DomainService {
  constructor(opts) {
    super({ ...opts, collection: 'tasks' });
  }

  board() {
    const statuses = ['todo', 'doing', 'blocked', 'done', 'cancelled'];
    const board = Object.fromEntries(statuses.map((s) => [s, []]));
    for (const task of this.list({ limit: 1000 }).items) board[task.status].push(task);
    return board;
  }
}

export function createDomainServices({ store, audit = null }) {
  const plain = (collection) => new DomainService({ store, audit, collection });
  return {
    cases: new CasesService({ store, audit }),
    sources: plain('sources'),
    notes: new NotesService({ store, audit }),
    entities: plain('entities'),
    relationships: new RelationshipsService({ store, audit }),
    claims: new ClaimsService({ store, audit }),
    claimEvidence: plain('claim_evidence'),
    hypotheses: new HypothesesService({ store, audit }),
    hypothesisEvidence: plain('hypothesis_evidence'),
    events: new EventsService({ store, audit }),
    tasks: new TasksService({ store, audit }),
    mindmaps: plain('mindmaps'),
    whiteboards: plain('whiteboards'),
    tags: plain('tags'),
    objectTags: plain('object_tags'),
    savedSearches: plain('saved_searches'),
    retentionPolicies: plain('retention_policies'),
    retentionEvents: plain('retention_events'),
    reports: plain('reports'),
    reportSnapshots: plain('report_snapshots'),
    backupRecords: plain('backup_records'),
  };
}
