import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';

const schemas = {
  cases: {
    fields: {
      title: { type: 'string', required: true, maxLength: 200 },
      status: { type: 'enum', values: ['planning', 'active', 'archived'], default: 'planning' },
    },
    indexes: [{ fields: ['status'] }],
  },
  evidence: {
    fields: {
      caseId: { type: 'id', required: true },
      title: { type: 'string', required: true },
      sha256: { type: 'string', required: true, pattern: /^[a-f0-9]{64}$/ },
    },
    refs: [{ field: 'caseId', collection: 'cases' }],
    indexes: [{ fields: ['sha256'], unique: true }, { fields: ['caseId'] }],
  },
};

const sha = (n) => String(n).padStart(64, '0').slice(-64).replace(/[^a-f0-9]/g, 'a');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-store-'));
}

async function openStore(dir) {
  return DocumentStore.open({ dir, schemas });
}

test('persists documents and reopens them', async () => {
  const dir = tempDir();
  const store = await openStore(dir);
  const c = store.insert('cases', { title: 'Operação Aurora' });
  assert.equal(c.status, 'planning');
  assert.equal(c.version, 1);
  assert.ok(c.id);
  assert.ok(c.createdAt);
  store.close();

  const reopened = await openStore(dir);
  const got = reopened.get('cases', c.id);
  assert.equal(got.title, 'Operação Aurora');
  assert.equal(got.version, 1);
  reopened.close();
});

test('rejects documents that violate the schema', async () => {
  const store = await openStore(tempDir());
  assert.throws(() => store.insert('cases', {}), (err) => err.code === 'VALIDATION');
  assert.throws(
    () => store.insert('cases', { title: 'x'.repeat(201) }),
    (err) => err.code === 'VALIDATION',
  );
  assert.throws(
    () => store.insert('cases', { title: 'ok', status: 'nonsense' }),
    (err) => err.code === 'VALIDATION',
  );
  store.close();
});

test('enforces referential integrity', async () => {
  const store = await openStore(tempDir());
  assert.throws(
    () => store.insert('evidence', { caseId: 'missing', title: 'doc', sha256: sha(1) }),
    (err) => err.code === 'REF_NOT_FOUND',
  );
  const c = store.insert('cases', { title: 'Caso 1' });
  const e = store.insert('evidence', { caseId: c.id, title: 'doc', sha256: sha(1) });
  assert.equal(e.caseId, c.id);
  assert.throws(() => store.remove('cases', c.id), (err) => err.code === 'REF_IN_USE');
  store.close();
});

test('rolls back a failed transaction', async () => {
  const store = await openStore(tempDir());
  assert.throws(() =>
    store.transaction((tx) => {
      tx.insert('cases', { title: 'vai sumir' });
      throw new Error('boom');
    }),
  );
  assert.equal(store.list('cases').total, 0);
  store.close();
});

test('recovers from a truncated trailing WAL line after a crash', async () => {
  const dir = tempDir();
  const store = await openStore(dir);
  store.insert('cases', { title: 'primeiro' });
  store.insert('cases', { title: 'segundo' });
  // simulate a crash mid-append: no snapshot, half a line at the end
  store.close({ snapshot: false });
  const wal = path.join(dir, 'store.wal');
  const content = fs.readFileSync(wal);
  fs.writeFileSync(wal, content.subarray(0, content.length - 40));

  const reopened = await openStore(dir);
  const titles = reopened.list('cases').items.map((c) => c.title);
  assert.deepEqual(titles, ['primeiro']);
  reopened.close();
});

test('detects tampering in the WAL hash chain', async () => {
  const dir = tempDir();
  const store = await openStore(dir);
  store.insert('cases', { title: 'integro' });
  store.insert('cases', { title: 'outro' });
  store.close({ snapshot: false });
  const wal = path.join(dir, 'store.wal');
  const lines = fs.readFileSync(wal, 'utf8').trim().split('\n');
  const parsed = JSON.parse(lines[0]);
  parsed.ops[0].doc.title = 'adulterado';
  lines[0] = JSON.stringify(parsed);
  fs.writeFileSync(wal, lines.join('\n') + '\n');

  await assert.rejects(() => openStore(dir), (err) => err.code === 'INTEGRITY');
});

test('enforces unique indexes', async () => {
  const store = await openStore(tempDir());
  const c = store.insert('cases', { title: 'Caso' });
  store.insert('evidence', { caseId: c.id, title: 'a', sha256: sha(2) });
  assert.throws(
    () => store.insert('evidence', { caseId: c.id, title: 'b', sha256: sha(2) }),
    (err) => err.code === 'UNIQUE_VIOLATION',
  );
  store.close();
});

test('detects concurrent update conflicts via versions', async () => {
  const store = await openStore(tempDir());
  const c = store.insert('cases', { title: 'Caso' });
  const updated = store.update('cases', c.id, { status: 'active' }, { expectedVersion: 1 });
  assert.equal(updated.version, 2);
  assert.throws(
    () => store.update('cases', c.id, { title: 'x' }, { expectedVersion: 1 }),
    (err) => err.code === 'CONFLICT',
  );
  store.close();
});

test('filters, sorts and paginates listings', async () => {
  const store = await openStore(tempDir());
  store.insert('cases', { title: 'b', status: 'active' });
  store.insert('cases', { title: 'a', status: 'active' });
  store.insert('cases', { title: 'c', status: 'planning' });
  const active = store.list('cases', { filter: { status: 'active' }, sort: { field: 'title', dir: 'asc' } });
  assert.equal(active.total, 2);
  assert.deepEqual(active.items.map((c) => c.title), ['a', 'b']);
  const page = store.list('cases', { sort: { field: 'title', dir: 'asc' }, limit: 2, offset: 2 });
  assert.equal(page.total, 3);
  assert.deepEqual(page.items.map((c) => c.title), ['c']);
  store.close();
});

test('rejects an unknown collection instead of creating it silently', async () => {
  const store = await openStore(tempDir());
  assert.throws(() => store.insert('invented', { a: 1 }), (err) => err.code === 'UNKNOWN_COLLECTION');
  store.close();
});

test('locks the store against a second concurrent writer', async () => {
  const dir = tempDir();
  const store = await openStore(dir);
  await assert.rejects(() => openStore(dir), (err) => err.code === 'LOCKED');
  store.close();
  const reopened = await openStore(dir);
  reopened.close();
});
