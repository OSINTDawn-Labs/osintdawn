import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WorkspaceService } from '../../backend/src/domains/workspace-service.mjs';
import { FAST_KDF } from '../../backend/src/security/crypto.mjs';
import { ObjectVault } from '../../backend/src/storage/object-vault.mjs';
import { EvidenceService } from '../../backend/src/domains/evidence-service.mjs';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-png-body-for-tests'),
]);

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-evidence-'));
  const ws = new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF, actor: 'teste' });
  const { workspace } = await ws.create({ name: 'Evidências', password: 'senha forte 1' });
  const cur = ws.current();
  const dir = ws.directoryOf(workspace.id);
  const vault = new ObjectVault({ dir: path.join(dir, 'objects'), encryptor: cur.encryptor });
  const service = new EvidenceService({
    store: cur.store,
    vault,
    audit: cur.audit,
    actor: 'teste',
    appVersion: '0.1.0-test',
    exportsDir: path.join(dir, 'exports'),
  });
  const kase = cur.store.insert('cases', { title: 'Caso de teste' });
  return { ws, store: cur.store, vault, service, kase, dir };
}

test('object vault stores encrypted content addressed by SHA-256', async () => {
  const { vault, dir } = await setup();
  const data = Buffer.from('conteúdo ultra secreto da evidência');
  const { sha256, size } = vault.put(data);
  assert.equal(size, data.length);
  assert.equal(sha256.length, 64);
  const files = fs.readdirSync(path.join(dir, 'objects'), { recursive: true }).filter((f) => String(f).endsWith('.dawn'));
  assert.equal(files.length, 1);
  const raw = fs.readFileSync(path.join(dir, 'objects', files[0]));
  assert.ok(!raw.includes(Buffer.from('ultra secreto')));
  assert.deepEqual(vault.get(sha256), data);
  // identical content is deduplicated
  assert.equal(vault.put(data).sha256, sha256);
});

test('object vault detects tampered objects', async () => {
  const { vault, dir } = await setup();
  const { sha256 } = vault.put(Buffer.from('evidência original'));
  const file = path.join(dir, 'objects', sha256.slice(0, 2), sha256.slice(2, 4), `${sha256}.dawn`);
  const raw = fs.readFileSync(file);
  raw[raw.length - 1] ^= 0xff;
  fs.writeFileSync(file, raw);
  assert.throws(() => vault.get(sha256), (err) => err.code === 'INTEGRITY');
});

test('imports evidence, preserving metadata and recording custody', async () => {
  const { service, store, kase } = await setup();
  const ev = await service.importEvidence({
    buffer: PNG,
    originalName: 'captura.png',
    declaredMime: 'image/png',
    caseIds: [kase.id],
    custodian: 'analista',
    acquisitionMethod: 'download manual',
  });
  assert.equal(ev.originalName, 'captura.png');
  assert.equal(ev.mime, 'image/png');
  assert.equal(ev.size, PNG.length);
  assert.equal(ev.caseIds[0], kase.id);
  const custody = store.list('custody_events', { filter: { evidenceId: ev.id } }).items;
  assert.equal(custody.length, 1);
  assert.equal(custody[0].action, 'imported');
  assert.equal(custody[0].newHash.length, 64);
});

test('flags extension/content mismatch instead of trusting the extension', async () => {
  const { service } = await setup();
  const ev = await service.importEvidence({ buffer: PNG, originalName: 'mentira.pdf', declaredMime: 'application/pdf' });
  assert.equal(ev.detectedType, 'image/png');
  assert.equal(ev.mime, 'image/png');
  assert.ok(ev.warnings.some((w) => /diverg|declarad/i.test(w)));
  assert.equal(ev.parseAllowed, false);
});

test('marks duplicated content and keeps a single object', async () => {
  const { service, vault } = await setup();
  const first = await service.importEvidence({ buffer: PNG, originalName: 'a.png' });
  const second = await service.importEvidence({ buffer: PNG, originalName: 'b.png' });
  assert.equal(second.duplicateOf, first.id);
  assert.equal(second.storedSha256, first.storedSha256);
  assert.equal(vault.listObjects().length, 1);
});

test('verification confirms the hash and records the event', async () => {
  const { service, store } = await setup();
  const ev = await service.importEvidence({ buffer: PNG, originalName: 'ok.png' });
  const result = await service.verify(ev.id);
  assert.equal(result.ok, true);
  const events = store.list('custody_events', { filter: { evidenceId: ev.id } }).items.map((e) => e.action);
  assert.deepEqual(events, ['imported', 'verified']);
  assert.equal(store.get('evidence', ev.id).status, 'verified');
});

test('verification detects a modified object and records failure', async () => {
  const { service, store, vault } = await setup();
  const ev = await service.importEvidence({ buffer: PNG, originalName: 'vai-sumir.png' });
  const file = vault.objectPath(ev.storedSha256);
  const raw = fs.readFileSync(file);
  raw[raw.length - 2] ^= 0xff;
  fs.writeFileSync(file, raw);
  const result = await service.verify(ev.id);
  assert.equal(result.ok, false);
  assert.equal(store.get('evidence', ev.id).status, 'verification_failed');
  const events = store.list('custody_events', { filter: { evidenceId: ev.id } }).items.map((e) => e.action);
  assert.deepEqual(events, ['imported', 'verification_failed']);
});

test('custody chain verifies and detects tampering', async () => {
  const { service, store } = await setup();
  const ev = await service.importEvidence({ buffer: PNG, originalName: 'chain.png' });
  await service.verify(ev.id);
  assert.equal(service.verifyCustody(ev.id).ok, true);
  const [first] = store.list('custody_events', { filter: { evidenceId: ev.id } }).items;
  store.update('custody_events', first.id, { method: 'adulterado' });
  assert.equal(service.verifyCustody(ev.id).ok, false);
});

test('rejects oversized imports and enforces batch limits', async () => {
  const { service } = await setup();
  const big = Buffer.alloc(101, 0x41);
  await assert.rejects(
    () => service.importEvidence({ buffer: big, originalName: 'grande.txt', limits: { maxFileSize: 100 } }),
    (err) => err.code === 'LIMIT_EXCEEDED',
  );
  const batch = [{ buffer: PNG, originalName: '1.png' }, { buffer: PNG, originalName: '2.png' }];
  await assert.rejects(() => service.importBatch(batch, { maxItems: 1 }), (err) => err.code === 'LIMIT_EXCEEDED');
});

test('controlled export writes a decrypted copy with a safe name', async () => {
  const { service, store, dir } = await setup();
  const ev = await service.importEvidence({ buffer: PNG, originalName: '../../etc/evil name.png' });
  const exported = await service.exportEvidence(ev.id);
  assert.ok(exported.path.startsWith(path.join(dir, 'exports')));
  assert.ok(!exported.path.includes('..'));
  assert.deepEqual(fs.readFileSync(exported.path), PNG);
  const events = store.list('custody_events', { filter: { evidenceId: ev.id } }).items.map((e) => e.action);
  assert.ok(events.includes('exported'));
});
