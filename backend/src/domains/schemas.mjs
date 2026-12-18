/**
 * Declarative schemas for every persisted collection.
 *
 * Types understood by core/validate.mjs: string, text, id, enum, number,
 * integer, boolean, timestamp, array, object, hash, any.
 * `refs` are enforced as foreign keys by the document store.
 * `indexes` back uniqueness and lookups.
 */

const str = (opts = {}) => ({ type: 'string', ...opts });
const text = (opts = {}) => ({ type: 'text', ...opts });
const id = (opts = {}) => ({ type: 'id', required: true, ...opts });
const optId = (opts = {}) => ({ type: 'id', ...opts });
const ts = (opts = {}) => ({ type: 'timestamp', ...opts });
const enumType = (values, opts = {}) => ({ type: 'enum', values, ...opts });
const bool = (opts = {}) => ({ type: 'boolean', ...opts });
const arr = (opts = {}) => ({ type: 'array', ...opts });
const obj = (opts = {}) => ({ type: 'object', ...opts });
const num = (opts = {}) => ({ type: 'number', ...opts });

import {
  CASE_STATUSES,
  PRIORITIES,
  CLAIM_CLASSES,
  EVIDENCE_STANCES,
  HYPOTHESIS_STANCES,
  ENTITY_TYPES,
  SOURCE_TYPES,
  EVENT_PRECISION,
} from '../../../shared/enums.mjs';

export { CASE_STATUSES, PRIORITIES, CLAIM_CLASSES, EVIDENCE_STANCES, HYPOTHESIS_STANCES, ENTITY_TYPES, SOURCE_TYPES, EVENT_PRECISION };

const base = {
  archivedAt: ts(),
};

export const schemas = {
  cases: {
    fields: {
      code: str({ maxLength: 60 }),
      title: str({ required: true, maxLength: 300 }),
      category: str({ maxLength: 120 }),
      description: text(),
      question: text(),
      objective: text(),
      purpose: text(),
      legalBasis: text(),
      scopeIncluded: text(),
      scopeExcluded: text(),
      methodology: text(),
      limitations: text(),
      owner: str({ maxLength: 200 }),
      status: enumType(CASE_STATUSES, { default: 'planning' }),
      priority: enumType(PRIORITIES, { default: 'medium' }),
      openedAt: ts(),
      dueAt: ts(),
      reviewAt: ts(),
      retentionUntil: ts(),
      notes: text(),
      ...base,
    },
    indexes: [{ fields: ['status'] }, { fields: ['code'] }],
  },

  sources: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      type: enumType(SOURCE_TYPES, { default: 'other' }),
      url: str({ maxLength: 2048 }),
      author: str({ maxLength: 300 }),
      publisher: str({ maxLength: 300 }),
      institution: str({ maxLength: 300 }),
      isbn: str({ maxLength: 40 }),
      issn: str({ maxLength: 40 }),
      doi: str({ maxLength: 200 }),
      edition: str({ maxLength: 80 }),
      volume: str({ maxLength: 80 }),
      pages: str({ maxLength: 80 }),
      publishedAt: ts(),
      obtainedAt: ts(),
      method: text(),
      limitations: text(),
      language: str({ maxLength: 40 }),
      kind: enumType(['primary', 'secondary', 'undetermined'], { default: 'undetermined' }),
      reliability: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      notes: text(),
      caseIds: arr({ maxItems: 1000 }),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
    indexes: [{ fields: ['type'] }],
  },

  evidence: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      originalName: str({ required: true, maxLength: 500 }),
      storedSha256: { type: 'hash', required: true },
      mime: str({ required: true, maxLength: 200 }),
      detectedType: str({ maxLength: 200 }),
      size: num({ required: true, min: 0 }),
      sourceId: optId(),
      caseIds: arr({ maxItems: 1000 }),
      acquiredAt: ts(),
      acquisitionMethod: text(),
      custodian: str({ maxLength: 200 }),
      status: enumType(['quarantined', 'stored', 'rejected', 'missing', 'verified', 'verification_failed'], { default: 'stored' }),
      duplicateOf: optId(),
      notes: text(),
      warnings: arr({ maxItems: 100 }),
      parseAllowed: bool({ default: true }),
      importJobId: optId(),
      ...base,
    },
    refs: [
      { field: 'sourceId', collection: 'sources' },
      { field: 'caseIds', collection: 'cases' },
      { field: 'duplicateOf', collection: 'evidence' },
    ],
    indexes: [{ fields: ['storedSha256'] }, { fields: ['status'] }],
  },

  custody_events: {
    fields: {
      evidenceId: id(),
      seq: { type: 'integer', required: true, min: 1 },
      action: enumType(['imported', 'verified', 'verification_failed', 'exported', 'opened', 'annotated', 'derivative_created', 'quarantined', 'rejected']),
      actor: str({ required: true, maxLength: 200 }),
      at: ts({ required: true }),
      method: text(),
      justification: text(),
      prevHash: str({ maxLength: 128 }),
      newHash: str({ maxLength: 128 }),
      appVersion: str({ maxLength: 40 }),
      result: enumType(['success', 'failure', 'partial'], { default: 'success' }),
      parentId: optId(),
      details: obj(),
    },
    refs: [
      { field: 'evidenceId', collection: 'evidence' },
      { field: 'parentId', collection: 'custody_events' },
    ],
    indexes: [{ fields: ['evidenceId'] }],
  },

  entities: {
    fields: {
      name: str({ required: true, maxLength: 300 }),
      type: enumType(ENTITY_TYPES, { default: 'other' }),
      description: text(),
      aliases: arr({ maxItems: 200 }),
      identifiers: arr({ maxItems: 200 }),
      attributes: obj(),
      caseIds: arr({ maxItems: 1000 }),
      confidence: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      status: enumType(['active', 'merged', 'archived'], { default: 'active' }),
      mergedInto: optId(),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }, { field: 'mergedInto', collection: 'entities' }],
    indexes: [{ fields: ['type'] }, { fields: ['status'] }],
  },

  relationships: {
    fields: {
      fromId: id(),
      fromCollection: str({ required: true, maxLength: 60 }),
      toId: id(),
      toCollection: str({ required: true, maxLength: 60 }),
      kind: str({ required: true, maxLength: 100 }),
      directed: bool({ default: true }),
      description: text(),
      periodStart: ts(),
      periodEnd: ts(),
      timePrecision: enumType(EVENT_PRECISION, { default: 'unknown' }),
      status: enumType(['asserted', 'hypothetical', 'disputed', 'refuted'], { default: 'asserted' }),
      epistemology: enumType(['observed', 'reported', 'inferred', 'assessed'], { default: 'assessed' }),
      confidence: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      author: str({ maxLength: 200 }),
      caseIds: arr({ maxItems: 1000 }),
      sourceIds: arr({ maxItems: 500 }),
      evidenceIds: arr({ maxItems: 500 }),
      ...base,
    },
    refs: [
      { field: 'caseIds', collection: 'cases' },
      { field: 'sourceIds', collection: 'sources' },
      { field: 'evidenceIds', collection: 'evidence' },
    ],
    indexes: [{ fields: ['fromId'] }, { fields: ['toId'] }],
  },

  claims: {
    fields: {
      text: text({ required: true }),
      classification: enumType(CLAIM_CLASSES, { required: true }),
      confidence: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      caseIds: arr({ maxItems: 500 }),
      sourceIds: arr({ maxItems: 500 }),
      notes: text(),
      status: enumType(['open', 'accepted', 'rejected', 'superseded'], { default: 'open' }),
      ...base,
    },
    refs: [
      { field: 'caseIds', collection: 'cases' },
      { field: 'sourceIds', collection: 'sources' },
    ],
    indexes: [{ fields: ['classification'] }],
  },

  claim_evidence: {
    fields: {
      claimId: id(),
      evidenceId: id(),
      stance: enumType(EVIDENCE_STANCES, { required: true }),
      justification: text({ required: true }),
      author: str({ maxLength: 200 }),
    },
    refs: [
      { field: 'claimId', collection: 'claims' },
      { field: 'evidenceId', collection: 'evidence' },
    ],
    indexes: [{ fields: ['claimId'] }, { fields: ['evidenceId'] }],
  },

  hypotheses: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      description: text(),
      caseIds: arr({ maxItems: 500 }),
      status: enumType(['proposed', 'active', 'supported', 'refuted', 'inconclusive', 'merged'], { default: 'proposed' }),
      confidence: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      assumptions: arr({ maxItems: 200 }),
      predictions: arr({ maxItems: 200 }),
      notes: text(),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
  },

  hypothesis_evidence: {
    fields: {
      hypothesisId: id(),
      evidenceId: id(),
      stance: enumType(HYPOTHESIS_STANCES, { required: true }),
      weight: enumType(['weak', 'moderate', 'strong'], { default: 'moderate' }),
      justification: text({ required: true }),
      author: str({ maxLength: 200 }),
    },
    refs: [
      { field: 'hypothesisId', collection: 'hypotheses' },
      { field: 'evidenceId', collection: 'evidence' },
    ],
    indexes: [{ fields: ['hypothesisId'] }],
  },

  events: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      description: text(),
      startAt: ts({ required: true }),
      endAt: ts(),
      precision: enumType(EVENT_PRECISION, { default: 'unknown' }),
      timezone: str({ maxLength: 64 }),
      place: str({ maxLength: 300 }),
      sourceIds: arr({ maxItems: 500 }),
      evidenceIds: arr({ maxItems: 500 }),
      entityIds: arr({ maxItems: 500 }),
      caseIds: arr({ maxItems: 500 }),
      status: enumType(['reported', 'confirmed', 'disputed', 'approximate'], { default: 'reported' }),
      epistemology: enumType(['observed', 'reported', 'inferred', 'assessed'], { default: 'reported' }),
      confidence: enumType(['unknown', 'low', 'medium', 'high'], { default: 'unknown' }),
      notes: text(),
      ...base,
    },
    refs: [
      { field: 'sourceIds', collection: 'sources' },
      { field: 'evidenceIds', collection: 'evidence' },
      { field: 'entityIds', collection: 'entities' },
      { field: 'caseIds', collection: 'cases' },
    ],
    indexes: [{ fields: ['startAt'] }],
  },

  notes: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      folder: str({ maxLength: 300 }),
      content: text({ maxLength: 2_000_000 }),
      frontmatter: obj(),
      tags: arr({ maxItems: 200 }),
      favorite: bool({ default: false }),
      caseIds: arr({ maxItems: 500 }),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
    indexes: [{ fields: ['title'] }, { fields: ['folder'] }],
  },

  note_versions: {
    fields: { noteId: id(), content: text(), title: str(), reason: str({ maxLength: 120 }) },
    refs: [{ field: 'noteId', collection: 'notes' }],
    indexes: [{ fields: ['noteId'] }],
  },

  note_links: {
    fields: {
      fromNoteId: id(),
      targetRaw: str({ required: true, maxLength: 500 }),
      targetType: enumType(['note', 'entity', 'case', 'evidence', 'source', 'claim', 'unknown'], { default: 'unknown' }),
      targetId: optId(),
      alias: str({ maxLength: 300 }),
      heading: str({ maxLength: 300 }),
    },
    refs: [{ field: 'fromNoteId', collection: 'notes' }],
    indexes: [{ fields: ['fromNoteId'] }, { fields: ['targetId'] }],
  },

  tags: {
    fields: { name: str({ required: true, maxLength: 100 }), color: str({ maxLength: 30 }) },
    indexes: [{ fields: ['name'], unique: true }],
  },

  object_tags: {
    fields: { objectCollection: str({ required: true }), objectId: id(), tagId: id() },
    refs: [{ field: 'tagId', collection: 'tags' }],
    indexes: [{ fields: ['tagId'] }, { fields: ['objectCollection', 'objectId'] }],
  },

  mindmaps: {
    fields: {
      title: str({ required: true, maxLength: 300 }),
      caseIds: arr({ maxItems: 500 }),
      nodes: arr({ maxItems: 5000 }),
      edges: arr({ maxItems: 10000 }),
      layout: enumType(['radial', 'hierarchical', 'tree'], { default: 'hierarchical' }),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
  },

  whiteboards: {
    fields: {
      title: str({ required: true, maxLength: 300 }),
      caseIds: arr({ maxItems: 500 }),
      elements: arr({ maxItems: 5000 }),
      viewport: obj(),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
  },

  datasets: {
    fields: {
      title: str({ required: true, maxLength: 300 }),
      caseIds: arr({ maxItems: 500 }),
      originalName: str({ maxLength: 500 }),
      format: enumType(['csv', 'tsv', 'json', 'jsonl', 'xlsx']),
      sha256: { type: 'hash' },
      rows: { type: 'integer' },
      columns: arr({ maxItems: 5000 }),
      schemaVersion: { type: 'integer', min: 1 },
      mapping: obj(),
      report: obj(),
      rowsFile: str({ maxLength: 300 }),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }],
  },

  tasks: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      description: text(),
      status: enumType(['todo', 'doing', 'blocked', 'done', 'cancelled'], { default: 'todo' }),
      priority: enumType(PRIORITIES, { default: 'medium' }),
      dueAt: ts(),
      caseIds: arr({ maxItems: 500 }),
      links: arr({ maxItems: 200 }),
      parentId: optId(),
      checklist: arr({ maxItems: 200 }),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }, { field: 'parentId', collection: 'tasks' }],
  },

  reports: {
    fields: {
      title: str({ required: true, maxLength: 400 }),
      caseIds: arr({ maxItems: 500 }),
      templateId: str({ required: true, maxLength: 100 }),
      status: enumType(['draft', 'issued', 'archived'], { default: 'draft' }),
      lastSnapshotId: optId(),
      ...base,
    },
    refs: [{ field: 'caseIds', collection: 'cases' }, { field: 'lastSnapshotId', collection: 'report_snapshots' }],
  },

  report_snapshots: {
    fields: {
      reportId: id(),
      templateId: str({ required: true, maxLength: 100 }),
      generatedAt: ts({ required: true }),
      appVersion: str({ maxLength: 40 }),
      dataHash: { type: 'hash', required: true },
      manifestHash: { type: 'hash', required: true },
      content: text({ required: true, maxLength: 5_000_000 }),
      format: enumType(['markdown', 'html', 'json'], { default: 'markdown' }),
      citationCount: { type: 'integer', min: 0 },
    },
    refs: [{ field: 'reportId', collection: 'reports' }],
    indexes: [{ fields: ['reportId'] }],
  },

  audit_events: {
    fields: {
      seq: { type: 'integer', required: true },
      action: str({ required: true, maxLength: 120 }),
      actor: str({ required: true, maxLength: 200 }),
      objectCollection: str({ maxLength: 60 }),
      objectId: str({ maxLength: 128 }),
      result: enumType(['success', 'failure', 'denied'], { default: 'success' }),
      reason: text(),
      appVersion: str({ maxLength: 40 }),
      prevHash: { type: 'hash', required: true },
      hash: { type: 'hash', required: true },
      parentHash: { type: 'hash' },
      at: ts({ required: true }),
      details: obj(),
    },
    indexes: [{ fields: ['seq'], unique: true }, { fields: ['objectCollection', 'objectId'] }],
  },

  security_events: {
    fields: {
      kind: str({ required: true, maxLength: 120 }),
      severity: enumType(['info', 'warning', 'critical'], { default: 'info' }),
      details: obj(),
      at: ts({ required: true }),
    },
  },

  retention_policies: {
    fields: {
      name: str({ required: true, maxLength: 200 }),
      scope: enumType(['workspace', 'case', 'evidence', 'notes', 'audit'], { default: 'workspace' }),
      classification: str({ maxLength: 100 }),
      days: { type: 'integer', required: true, min: 0 },
      action: enumType(['review', 'archive', 'delete']),
      enabled: bool({ default: true }),
    },
  },

  retention_events: {
    fields: {
      policyId: optId(),
      objectCollection: str({ maxLength: 60 }),
      objectId: str({ maxLength: 128 }),
      decision: enumType(['flagged', 'kept', 'archived', 'deleted', 'anonymized']),
      actor: str({ maxLength: 200 }),
      justification: text(),
      at: ts({ required: true }),
    },
    refs: [{ field: 'policyId', collection: 'retention_policies' }],
  },

  backup_records: {
    fields: {
      path: str({ required: true, maxLength: 1024 }),
      createdAt: ts({ required: true }),
      size: { type: 'integer', min: 0 },
      sha256: { type: 'hash' },
      verified: bool({ default: false }),
      workspaceId: str({ maxLength: 128 }),
      kind: enumType(['manual', 'automatic', 'pre_migration']),
    },
  },

  saved_searches: {
    fields: { name: str({ required: true, maxLength: 200 }), query: text({ required: true }), filters: obj() },
    indexes: [{ fields: ['name'] }],
  },

  app_settings: {
    fields: { value: { type: 'any' }, updatedAt: ts() },
  },

  local_profiles: {
    fields: { displayName: str({ required: true, maxLength: 200 }), role: str({ maxLength: 100 }) },
  },

  import_jobs: {
    fields: {
      fileName: str({ maxLength: 500 }),
      format: str({ maxLength: 20 }),
      status: enumType(['pending', 'running', 'done', 'failed', 'cancelled']),
      report: obj(),
      at: ts({ required: true }),
    },
  },
};

/** Collections that are append-only by policy for domain services. */
export const APPEND_ONLY_COLLECTIONS = ['audit_events', 'custody_events', 'security_events', 'note_versions'];
