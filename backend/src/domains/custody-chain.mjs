import { hashObject, GENESIS_HASH } from '../store/hash-chain.mjs';

export const CUSTODY_FIELDS = [
  'evidenceId', 'seq', 'action', 'actor', 'at', 'method', 'justification',
  'prevHash', 'appVersion', 'result', 'details',
];

export function custodyCore(event) {
  const out = {};
  for (const field of CUSTODY_FIELDS) out[field] = event[field] ?? null;
  return out;
}

/** Verifies a per-evidence custody chain. Events must be sorted by seq asc. */
export function verifyCustodyEvents(events) {
  let prev = GENESIS_HASH;
  let expected = 1;
  for (const event of events) {
    if (event.seq !== expected) return { ok: false, count: events.length, error: `Sequência inválida em ${event.seq}.` };
    if (event.prevHash !== prev) return { ok: false, count: events.length, error: `Cadeia quebrada em ${event.seq}.` };
    if (hashObject(custodyCore(event)) !== event.newHash) {
      return { ok: false, count: events.length, error: `Evento ${event.seq} foi alterado.` };
    }
    prev = event.newHash;
    expected += 1;
  }
  return { ok: true, count: events.length };
}
