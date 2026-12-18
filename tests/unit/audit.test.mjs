import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';
import { schemas } from '../../backend/src/domains/schemas.mjs';
import { AuditService } from '../../backend/src/audit/audit-service.mjs';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-audit-'));
  const store = await DocumentStore.open({ dir, schemas });
  const audit = new AuditService({ store, appVersion: '0.1.0-test', actor: 'analista local' });
  return { dir, store, audit };
}

test('appends hash-chained audit events with increasing seq', async () => {
  const { store, audit } = await setup();
  const first = audit.append({ action: 'case.created', objectCollection: 'cases', objectId: 'c1' });
  const second = audit.append({ action: 'evidence.imported', objectCollection: 'evidence', objectId: 'e1' });
  assert.equal(first.seq, 1);
  assert.equal(second.seq, 2);
  assert.equal(second.prevHash, first.hash);
  assert.equal(first.actor, 'analista local');
  assert.equal(first.appVersion, '0.1.0-test');
  const verification = audit.verify();
  assert.equal(verification.ok, true);
  assert.equal(verification.count, 2);
  store.close();
});

test('verification fails when an audit event is modified', async () => {
  const { store, audit } = await setup();
  const ev = audit.append({ action: 'backup.created', objectCollection: 'backup_records', objectId: 'b1' });
  audit.append({ action: 'report.issued', objectCollection: 'reports', objectId: 'r1' });
  store.update('audit_events', ev.id, { action: 'backup.deleted' });
  const verification = audit.verify();
  assert.equal(verification.ok, false);
  assert.match(verification.error, /1/);
  store.close();
});

test('verification fails when the chain is broken by deletion', async () => {
  const { store, audit } = await setup();
  audit.append({ action: 'a' });
  const middle = audit.append({ action: 'b' });
  audit.append({ action: 'c' });
  store.remove('audit_events', middle.id);
  const verification = audit.verify();
  assert.equal(verification.ok, false);
  store.close();
});
