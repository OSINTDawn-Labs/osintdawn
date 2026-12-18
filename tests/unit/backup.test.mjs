import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WorkspaceService } from '../../backend/src/domains/workspace-service.mjs';
import { FAST_KDF } from '../../backend/src/security/crypto.mjs';
import { BackupService } from '../../backend/src/backup/backup-service.mjs';

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-backup-'));
  const ws = new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF });
  const { workspace } = await ws.create({ name: 'Workspace Backup', password: 'senha do workspace' });
  const cur = ws.current();
  cur.store.insert('cases', { title: 'Caso preservado' });
  const backup = new BackupService({ workspaceService: ws, kdf: FAST_KDF, appVersion: '0.1.0-test' });
  return { dataDir, ws, backup, workspace };
}

test('creates an encrypted backup with manifest and records it', async () => {
  const { ws, backup, workspace } = await setup();
  const record = await backup.createBackup({ password: 'senha do backup' });
  assert.ok(fs.existsSync(record.path));
  assert.equal(record.sha256.length, 64);
  assert.ok(record.files >= 4);
  const raw = fs.readFileSync(record.path);
  assert.ok(!raw.includes(Buffer.from('Caso preservado')));
  const records = ws.current().store.list('backup_records').items;
  assert.equal(records.length, 1);
  assert.equal(records[0].verified, true);
  assert.equal(records[0].workspaceId, workspace.id);
});

test('verifies a backup and restores it as a new workspace', async () => {
  const { ws, backup, workspace } = await setup();
  const record = await backup.createBackup({ password: 'senha do backup' });
  const verification = await backup.verifyBackup({ path: record.path, password: 'senha do backup' });
  assert.equal(verification.ok, true);
  assert.equal(verification.workspaceId, workspace.id);
  ws.lock();

  const restored = await backup.restoreBackup({ path: record.path, password: 'senha do backup' });
  assert.notEqual(restored.workspace.id, workspace.id);
  assert.match(restored.workspace.name, /restaurado/);
  assert.equal(ws.list().length, 2);
  await ws.open({ id: restored.workspace.id, password: 'senha do workspace' });
  assert.equal(ws.current().store.list('cases').items[0].title, 'Caso preservado');
  ws.lock();
});

test('rejects the wrong backup password and tampered packages', async () => {
  const { backup } = await setup();
  const record = await backup.createBackup({ password: 'senha do backup' });
  await assert.rejects(() => backup.verifyBackup({ path: record.path, password: 'senha errada' }), (err) => err.code === 'UNAUTHORIZED');
  const pkg = JSON.parse(fs.readFileSync(record.path, 'utf8'));
  const payload = Buffer.from(pkg.payload, 'base64');
  payload[payload.length - 5] ^= 0xff;
  pkg.payload = payload.toString('base64');
  const tampered = `${record.path}.tampered`;
  fs.writeFileSync(tampered, JSON.stringify(pkg));
  await assert.rejects(() => backup.verifyBackup({ path: tampered, password: 'senha do backup' }), (err) => err.code === 'INTEGRITY');
});

test('backup works for a locked workspace and excludes locks and transient files', async () => {
  const { ws, backup } = await setup();
  ws.lock();
  const record = await backup.createBackup({ password: 'senha do backup' });
  const verification = await backup.verifyBackup({ path: record.path, password: 'senha do backup' });
  assert.equal(verification.ok, true);
  assert.ok(!verification.files.some((f) => f.endsWith('store.lock')));
  assert.ok(!verification.files.some((f) => f.includes('/backups/')));
});

test('restore never overwrites an existing workspace directory', async () => {
  const { ws, backup } = await setup();
  const record = await backup.createBackup({ password: 'senha do backup' });
  const restored = await backup.restoreBackup({ path: record.path, password: 'senha do backup' });
  await assert.rejects(
    () => backup.restoreBackup({ path: record.path, password: 'senha do backup', forceId: restored.workspace.id }),
    (err) => err.code === 'CONFLICT' || err.code === 'VALIDATION',
  );
  ws.lock();
});

test('backup contents are complete enough to reopen the store', async () => {
  const { ws, backup } = await setup();
  const record = await backup.createBackup({ password: 'senha do backup' });
  ws.lock();
  const restored = await backup.restoreBackup({ path: record.path, password: 'senha do backup' });
  const files = fs.readdirSync(restored.directory);
  assert.ok(files.includes('store.wal'));
  assert.ok(files.includes('keyring.json'));
  assert.ok(files.includes('objects'));
  await ws.open({ id: restored.workspace.id, password: 'senha do workspace' });
  const audit = ws.current().audit.verify();
  assert.equal(audit.ok, true);
  ws.lock();
});
