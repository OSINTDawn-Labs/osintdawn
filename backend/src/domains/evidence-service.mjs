import fs from 'node:fs';
import path from 'node:path';
import { AppError } from '../core/errors.mjs';
import { ensureDir, safeJoin } from '../core/fs-util.mjs';
import { hashObject, GENESIS_HASH } from '../store/hash-chain.mjs';
import { inspectBuffer, sanitizeFileName } from '../imports/inspect.mjs';

export const DEFAULT_IMPORT_LIMITS = Object.freeze({
  maxFileSize: 50 * 1024 * 1024,
  maxItems: 200,
});

const CUSTODY_FIELDS = [
  'evidenceId', 'seq', 'action', 'actor', 'at', 'method', 'justification',
  'prevHash', 'appVersion', 'result', 'details',
];

function custodyCore(event) {
  const out = {};
  for (const field of CUSTODY_FIELDS) out[field] = event[field] ?? null;
  return out;
}

/**
 * Evidence lifecycle: secure import, content-addressed storage, per-evidence
 * custody chain and controlled export.
 *
 * Honest limits (documented in the evidence-custody docs): hashes prove that
 * the stored bytes match a reference; machine timestamps are not an
 * independent time attestation, and a local chain is tamper-evident only
 * against someone who does not control the machine and its keys.
 */
export class EvidenceService {
  constructor({ store, vault, audit = null, actor = 'local', appVersion = '0.0.0', exportsDir }) {
    this.store = store;
    this.vault = vault;
    this.audit = audit;
    this.actor = actor;
    this.appVersion = appVersion;
    this.exportsDir = exportsDir;
  }

  async importEvidence({
    buffer,
    originalName,
    declaredMime = '',
    caseIds = [],
    sourceId = null,
    acquiredAt = null,
    acquisitionMethod = null,
    custodian = null,
    limits = {},
  }) {
    const lim = { ...DEFAULT_IMPORT_LIMITS, ...limits };
    if (!buffer || buffer.length === 0) throw new AppError('VALIDATION', 'Arquivo vazio não pode ser importado.');
    if (buffer.length > lim.maxFileSize) {
      throw new AppError('LIMIT_EXCEEDED', `Arquivo excede o limite de ${lim.maxFileSize} bytes.`, { status: 413 });
    }
    const displayName = sanitizeFileName(originalName);
    const inspection = inspectBuffer(buffer, String(originalName ?? ''), declaredMime);
    const { sha256, size } = this.vault.put(buffer);
    const existing = this.store.list('evidence', { filter: { storedSha256: sha256 }, limit: 1 }).items[0] ?? null;
    const evidence = this.store.insert('evidence', {
      title: displayName,
      originalName: String(originalName ?? displayName).slice(0, 500),
      storedSha256: sha256,
      mime: inspection.mime,
      detectedType: inspection.mime,
      size,
      sourceId,
      caseIds,
      acquiredAt: acquiredAt ?? new Date().toISOString(),
      acquisitionMethod,
      custodian: custodian ?? this.actor,
      status: 'stored',
      duplicateOf: existing?.id ?? null,
      warnings: inspection.warnings,
      parseAllowed: inspection.parseAllowed,
      notes: declaredMime && declaredMime !== inspection.mime ? `MIME declarado: ${declaredMime}` : null,
    });
    this._appendCustody(evidence.id, 'imported', {
      method: acquisitionMethod,
      details: { sha256, size, mime: inspection.mime, originalName: displayName, duplicateOf: existing?.id ?? null },
    });
    this.audit?.append({ action: 'evidence.imported', objectCollection: 'evidence', objectId: evidence.id });
    return evidence;
  }

  async importBatch(files, limits = {}) {
    const lim = { ...DEFAULT_IMPORT_LIMITS, ...limits };
    if (files.length > lim.maxItems) {
      throw new AppError('LIMIT_EXCEEDED', `Lote excede o máximo de ${lim.maxItems} arquivos.`, { status: 413 });
    }
    const imported = [];
    const errors = [];
    for (const file of files) {
      try {
        imported.push(await this.importEvidence({ ...file, limits: lim }));
      } catch (err) {
        errors.push({ originalName: file.originalName, code: err.code ?? 'ERROR', message: err.message });
      }
    }
    return { imported, errors };
  }

  _appendCustody(evidenceId, action, { method = null, justification = null, result = 'success', details = null } = {}) {
    return this.store.transaction((tx) => {
      const last = tx.list('custody_events', {
        filter: { evidenceId },
        sort: { field: 'seq', dir: 'desc' },
        limit: 1,
      }).items[0];
      const base = {
        evidenceId,
        seq: (last?.seq ?? 0) + 1,
        action,
        actor: this.actor,
        at: new Date().toISOString(),
        method,
        justification,
        prevHash: last?.newHash ?? GENESIS_HASH,
        appVersion: this.appVersion,
        result,
        details,
      };
      return tx.insert('custody_events', { ...base, newHash: hashObject(custodyCore(base)) });
    });
  }

  async verify(evidenceId) {
    const ev = this.store.get('evidence', evidenceId);
    if (!ev) throw new AppError('NOT_FOUND', 'Evidência não encontrada.', { status: 404 });
    const check = this.vault.verify(ev.storedSha256);
    this.store.update('evidence', ev.id, { status: check.ok ? 'verified' : 'verification_failed' });
    this._appendCustody(ev.id, check.ok ? 'verified' : 'verification_failed', {
      result: check.ok ? 'success' : 'failure',
      details: check.ok ? { sha256: ev.storedSha256 } : { error: check.error ?? null },
    });
    this.audit?.append({ action: 'evidence.verified', objectCollection: 'evidence', objectId: ev.id, result: check.ok ? 'success' : 'failure' });
    return { ok: check.ok, sha256: ev.storedSha256, error: check.error ?? null };
  }

  verifyCustody(evidenceId) {
    const events = this.store.list('custody_events', {
      filter: { evidenceId },
      sort: { field: 'seq', dir: 'asc' },
      limit: 1000,
    }).items;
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

  async exportEvidence(evidenceId, { name = null } = {}) {
    const ev = this.store.get('evidence', evidenceId);
    if (!ev) throw new AppError('NOT_FOUND', 'Evidência não encontrada.', { status: 404 });
    const data = this.vault.get(ev.storedSha256);
    ensureDir(this.exportsDir);
    const baseName = sanitizeFileName(name ?? ev.originalName);
    let fileName = baseName;
    if (fs.existsSync(safeJoin(this.exportsDir, fileName))) fileName = `${ev.storedSha256.slice(0, 8)}-${baseName}`;
    let counter = 1;
    while (fs.existsSync(safeJoin(this.exportsDir, fileName))) {
      fileName = `${ev.storedSha256.slice(0, 8)}-${counter++}-${baseName}`;
    }
    const target = safeJoin(this.exportsDir, fileName);
    fs.writeFileSync(target, data, { mode: 0o600 });
    this._appendCustody(ev.id, 'exported', { details: { path: target, sha256: ev.storedSha256 } });
    this.audit?.append({ action: 'evidence.exported', objectCollection: 'evidence', objectId: ev.id });
    return { path: target, sha256: ev.storedSha256 };
  }

  async readForProcessing(evidenceId) {
    const ev = this.store.get('evidence', evidenceId);
    if (!ev) throw new AppError('NOT_FOUND', 'Evidência não encontrada.', { status: 404 });
    if (!ev.parseAllowed) throw new AppError('UNSUPPORTED', 'Não há parser seguro aprovado para este formato.', { status: 415 });
    this._appendCustody(ev.id, 'opened', { details: { purpose: 'processing' } });
    return { evidence: ev, buffer: this.vault.get(ev.storedSha256) };
  }
}
