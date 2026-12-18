import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WorkspaceService } from '../../backend/src/domains/workspace-service.mjs';
import { FAST_KDF } from '../../backend/src/security/crypto.mjs';

function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-ws-'));
  return { dataDir, service: new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF }) };
}

test('creates a workspace with encrypted store and no plaintext secrets', async () => {
  const { dataDir, service } = setup();
  const created = await service.create({ name: 'Pesquisa Alpha', password: 'senha forte 1' });
  assert.ok(created.workspace.id);
  assert.ok(created.recoveryKey);
  const dir = path.join(dataDir, 'workspaces', created.workspace.id);
  assert.ok(fs.existsSync(path.join(dir, 'workspace.json')));
  assert.ok(fs.existsSync(path.join(dir, 'keyring.json')));
  const keyring = fs.readFileSync(path.join(dir, 'keyring.json'), 'utf8');
  assert.ok(!keyring.includes('senha forte 1'));
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'workspace.json'), 'utf8'));
  assert.equal(meta.name, 'Pesquisa Alpha');
  assert.deepEqual(service.list().map((w) => w.name), ['Pesquisa Alpha']);
  assert.equal(service.current().id, created.workspace.id);
  service.lock();
});

test('opening requires the right password and survives lock/reopen', async () => {
  const { service } = setup();
  const { workspace } = await service.create({ name: 'Caso Beta', password: 'senha forte 1' });
  service.lock();
  await assert.rejects(() => service.open({ id: workspace.id, password: 'errada' }), (err) => err.code === 'UNAUTHORIZED');
  const opened = await service.open({ id: workspace.id, password: 'senha forte 1' });
  assert.equal(opened.id, workspace.id);
  assert.equal(service.current().store.count('app_settings') >= 0, true);
  service.lock();
  assert.equal(service.current(), null);
});

test('a second service instance cannot open the same workspace concurrently', async () => {
  const { dataDir, service } = setup();
  const { workspace } = await service.create({ name: 'Concorrente', password: 'senha forte 1' });
  const other = new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF });
  await assert.rejects(() => other.open({ id: workspace.id, password: 'senha forte 1' }), (err) => err.code === 'LOCKED');
  service.lock();
  const reopened = await other.open({ id: workspace.id, password: 'senha forte 1' });
  assert.equal(reopened.id, workspace.id);
  other.lock();
});

test('one active workspace at a time per instance', async () => {
  const { service } = setup();
  const a = await service.create({ name: 'A', password: 'senha forte 1' });
  await assert.rejects(() => service.create({ name: 'B', password: 'senha forte 1' }), (err) => err.code === 'LOCKED');
  service.lock();
  const b = await service.create({ name: 'B', password: 'senha forte 1' });
  assert.ok(b.workspace.id);
  assert.equal(service.list().length, 2);
  service.lock();
});

test('registry persists across instances and supports rename/archive', async () => {
  const { dataDir, dataDir: _d, service } = setup();
  const { workspace } = await service.create({ name: 'Antigo', password: 'senha forte 1' });
  service.lock();
  service.rename(workspace.id, 'Novo nome');
  service.archive(workspace.id);
  const restarted = new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF });
  const [entry] = restarted.list();
  assert.equal(entry.name, 'Novo nome');
  assert.equal(entry.archived, true);
});

test('password change keeps the encrypted data readable', async () => {
  const { service } = setup();
  const { workspace } = await service.create({ name: 'Rotação', password: 'senha antiga 1' });
  service.current().store.insert('app_settings', { id: 'marca', value: 'dados preservados' });
  await service.changePassword({ id: workspace.id, oldPassword: 'senha antiga 1', newPassword: 'senha nova 2' });
  service.lock();
  await assert.rejects(() => service.open({ id: workspace.id, password: 'senha antiga 1' }), (err) => err.code === 'UNAUTHORIZED');
  await service.open({ id: workspace.id, password: 'senha nova 2' });
  assert.equal(service.current().store.get('app_settings', 'marca').value, 'dados preservados');
  service.lock();
});

test('recovery key unlocks the workspace', async () => {
  const { service } = setup();
  const { workspace, recoveryKey } = await service.create({ name: 'Recuperável', password: 'senha forte 1' });
  service.lock();
  const opened = await service.open({ id: workspace.id, recoveryKey });
  assert.equal(opened.id, workspace.id);
  service.lock();
});
