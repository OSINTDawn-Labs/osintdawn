import { hashObject, GENESIS_HASH } from '../store/hash-chain.mjs';

const AUDITED_FIELDS = ['seq', 'action', 'actor', 'objectCollection', 'objectId', 'result', 'reason', 'appVersion', 'prevHash', 'at', 'details'];

function core(event) {
  const out = {};
  for (const field of AUDITED_FIELDS) out[field] = event[field] ?? null;
  return out;
}

/**
 * Hash-chained, append-only audit trail kept inside the workspace store.
 * Any edit or removal of a past event breaks verify(); this proves
 * detectability, not immutability against an attacker who controls the
 * machine and keys (documented limitation).
 */
export class AuditService {
  constructor({ store, appVersion = '0.0.0', actor = 'local' }) {
    this.store = store;
    this.appVersion = appVersion;
    this.actor = actor;
  }

  append({ action, objectCollection = null, objectId = null, result = 'success', reason = null, details = null, actor = null }, { tx = null } = {}) {
    if (tx) return this._appendInTx(tx, { action, objectCollection, objectId, result, reason, details, actor });
    return this.store.transaction((t) => this._appendInTx(t, { action, objectCollection, objectId, result, reason, details, actor }));
  }

  _appendInTx(tx, { action, objectCollection, objectId, result, reason, details, actor }) {
    const last = tx.list('audit_events', { sort: { field: 'seq', dir: 'desc' }, limit: 1 }).items[0];
    const seq = (last?.seq ?? 0) + 1;
    const at = new Date().toISOString();
    const prevHash = last?.hash ?? GENESIS_HASH;
    const base = {
      seq,
      action,
      actor: actor ?? this.actor,
      objectCollection,
      objectId,
      result,
      reason,
      appVersion: this.appVersion,
      prevHash,
      at,
      details,
    };
    return tx.insert('audit_events', { ...base, hash: hashObject(core(base)), parentHash: last?.hash ?? null });
  }

  verify() {
    const { items } = this.store.list('audit_events', { sort: { field: 'seq', dir: 'asc' }, limit: 1000 });
    let prev = GENESIS_HASH;
    let expected = 1;
    for (const event of items) {
      if (event.seq !== expected) {
        return { ok: false, count: items.length, error: `Sequência de auditoria inválida no evento ${event.seq} (esperado ${expected}).` };
      }
      if (event.prevHash !== prev) {
        return { ok: false, count: items.length, error: `Cadeia quebrada no evento ${event.seq}: hash anterior divergente.` };
      }
      if (hashObject(core(event)) !== event.hash) {
        return { ok: false, count: items.length, error: `Evento ${event.seq} foi alterado após ser gravado.` };
      }
      prev = event.hash;
      expected += 1;
    }
    return { ok: true, count: items.length };
  }
}
