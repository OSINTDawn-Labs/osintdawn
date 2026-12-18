import { AppError } from '../core/errors.mjs';

const DECISIONS = new Set(['kept', 'archived', 'deleted', 'anonymized', 'flagged']);

/**
 * Retention and minimization tooling. The service *flags* and *records*
 * decisions; destructive actions require an explicit officer decision and are
 * always audited. It does not claim automatic LGPD compliance.
 */
export class GovernanceService {
  constructor({ store, audit = null, actor = 'local' }) {
    this.store = store;
    this.audit = audit;
    this.actor = actor;
  }

  expiring({ now = new Date().toISOString() } = {}) {
    const nowMs = Date.parse(now);
    const items = [];
    const seen = new Set();
    const push = (item) => {
      const key = `${item.objectCollection}:${item.objectId}:${item.reason}`;
      if (seen.has(key)) return;
      seen.add(key);
      items.push(item);
    };
    for (const kase of this.store.list('cases', { limit: 1000 }).items) {
      if (kase.retentionUntil && Date.parse(kase.retentionUntil) <= nowMs) {
        push({ objectCollection: 'cases', objectId: kase.id, title: kase.title, reason: 'retention_until', dueAt: kase.retentionUntil });
      }
    }
    for (const policy of this.store.list('retention_policies', { limit: 100 }).items) {
      if (!policy.enabled) continue;
      const cutoff = new Date(nowMs - Number(policy.days) * 86_400_000).toISOString();
      for (const [collection, schema] of Object.entries(this.store.schemas)) {
        if (!schema.fields?.archivedAt) continue;
        for (const doc of this.store.list(collection, { limit: 1000 }).items) {
          if (doc.archivedAt && doc.archivedAt <= cutoff) {
            push({ objectCollection: collection, objectId: doc.id, title: doc.title ?? doc.name ?? null, reason: `policy:${policy.id}`, dueAt: doc.archivedAt });
          }
        }
      }
    }
    return items.sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt)));
  }

  review({ objectCollection, objectId, decision, justification, policyId = null, confirmDelete = false }) {
    if (!justification || !String(justification).trim()) {
      throw new AppError('VALIDATION', 'Justificativa é obrigatória em decisões de retenção.');
    }
    if (!DECISIONS.has(decision)) throw new AppError('VALIDATION', `Decisão inválida: ${decision}`);
    const schema = this.store.schemas[objectCollection];
    if (!schema) throw new AppError('VALIDATION', 'Coleção inválida.');
    if (!this.store.has(objectCollection, objectId)) throw new AppError('NOT_FOUND', 'Objeto não encontrado.', { status: 404 });

    return this.store.transaction((tx) => {
      const event = tx.insert('retention_events', {
        policyId,
        objectCollection,
        objectId,
        decision,
        actor: this.actor,
        justification: String(justification).trim(),
        at: new Date().toISOString(),
      });
      if (decision === 'archived' && schema.fields?.archivedAt) {
        tx.update(objectCollection, objectId, { archivedAt: new Date().toISOString() });
      }
      if (decision === 'deleted') {
        if (!confirmDelete) {
          throw new AppError('VALIDATION', 'Exclusão requer confirmação explícita (confirmDelete) após revisão humana.');
        }
        tx.remove(objectCollection, objectId);
      }
      this.audit?.append(
        { action: 'retention.reviewed', objectCollection, objectId, details: { decision, policyId } },
        { tx },
      );
      return event;
    });
  }
}
