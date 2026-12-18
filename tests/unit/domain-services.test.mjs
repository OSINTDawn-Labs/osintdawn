import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';
import { schemas } from '../../backend/src/domains/schemas.mjs';
import { AuditService } from '../../backend/src/audit/audit-service.mjs';
import { createDomainServices } from '../../backend/src/domains/crud-services.mjs';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-domains-'));
  const store = await DocumentStore.open({ dir, schemas });
  const audit = new AuditService({ store, appVersion: '0.1.0-test' });
  const services = createDomainServices({ store, audit });
  return { store, audit, services };
}

test('CRUD with audit trail and soft archive', async () => {
  const { store, services } = await setup();
  const kase = services.cases.create({ title: 'Caso Alpha', status: 'in_analysis' });
  assert.equal(services.cases.get(kase.id).title, 'Caso Alpha');
  const updated = services.cases.update(kase.id, { priority: 'high' }, { expectedVersion: 1 });
  assert.equal(updated.priority, 'high');
  services.cases.archive(kase.id);
  assert.equal(services.cases.list().total, 0);
  assert.equal(services.cases.list({ includeArchived: true }).total, 1);
  const actions = store.list('audit_events').items.map((e) => e.action);
  assert.ok(actions.includes('cases.created'));
  assert.ok(actions.includes('cases.updated'));
  assert.ok(actions.includes('cases.archived'));
});

test('relationships validate both endpoints', async () => {
  const { services } = await setup();
  const entity = services.entities.create({ name: 'Aurora', type: 'company' });
  const other = services.entities.create({ name: 'Beta', type: 'organization' });
  assert.throws(
    () => services.relationships.create({ fromId: entity.id, fromCollection: 'entities', toId: '00000000-0000-4000-8000-000000000000', toCollection: 'entities', kind: 'partner' }),
    (err) => err.code === 'REF_NOT_FOUND',
  );
  const rel = services.relationships.create({ fromId: entity.id, fromCollection: 'entities', toId: other.id, toCollection: 'entities', kind: 'partner' });
  assert.equal(rel.kind, 'partner');
  assert.throws(
    () => services.relationships.create({ fromId: entity.id, fromCollection: 'invented', toId: other.id, toCollection: 'entities', kind: 'x' }),
    (err) => err.code === 'VALIDATION',
  );
});

test('claim evidence matrix joins stances with evidence metadata', async () => {
  const { services, store } = await setup();
  const ev = store.insert('evidence', { title: 'Contrato', originalName: 'contrato.pdf', storedSha256: 'b'.repeat(64), mime: 'application/pdf', size: 10 });
  const claim = services.claims.create({ text: 'O contrato foi assinado em 2020', classification: 'reported' });
  services.claimEvidence.create({ claimId: claim.id, evidenceId: ev.id, stance: 'supports', justification: 'assinatura visível' });
  const matrix = services.claims.evidenceMatrix(claim.id);
  assert.equal(matrix.claim.id, claim.id);
  assert.equal(matrix.links.length, 1);
  assert.equal(matrix.links[0].stance, 'supports');
  assert.equal(matrix.links[0].evidenceTitle, 'Contrato');
  assert.throws(
    () => services.claimEvidence.create({ claimId: claim.id, evidenceId: ev.id, stance: 'talvez', justification: 'x' }),
    (err) => err.code === 'VALIDATION',
  );
});

test('ACH matrix groups competing hypotheses against evidence', async () => {
  const { services, store } = await setup();
  const kase = services.cases.create({ title: 'Caso ACH' });
  const ev = store.insert('evidence', { title: 'E-mail', originalName: 'mail.txt', storedSha256: 'c'.repeat(64), mime: 'text/plain', size: 5, caseIds: [kase.id] });
  const h1 = services.hypotheses.create({ title: 'H1: houve reunião', caseIds: [kase.id] });
  const h2 = services.hypotheses.create({ title: 'H2: não houve reunião', caseIds: [kase.id] });
  services.hypothesisEvidence.create({ hypothesisId: h1.id, evidenceId: ev.id, stance: 'favors', weight: 'strong', justification: 'menciona reunião' });
  services.hypothesisEvidence.create({ hypothesisId: h2.id, evidenceId: ev.id, stance: 'against', weight: 'moderate', justification: 'contradiz' });
  const ach = services.hypotheses.ach(kase.id);
  assert.equal(ach.hypotheses.length, 2);
  assert.equal(ach.evidence.length, 1);
  assert.equal(ach.cells[h1.id][ev.id].stance, 'favors');
  assert.equal(ach.cells[h2.id][ev.id].stance, 'against');
  assert.equal(ach.summary[h1.id].favors, 1);
});

test('timeline orders events by start date and separates time fields', async () => {
  const { services } = await setup();
  services.events.create({ title: 'Depois', startAt: '2024-02-01T00:00:00Z', precision: 'day' });
  services.events.create({ title: 'Antes', startAt: '2023-01-01T00:00:00Z', precision: 'year' });
  const timeline = services.events.timeline();
  assert.deepEqual(timeline.items.map((e) => e.title), ['Antes', 'Depois']);
  const ev = services.events.get(timeline.items[0].id);
  assert.equal(ev.precision, 'year');
  assert.ok(ev.createdAt);
});

test('task board groups by status', async () => {
  const { services } = await setup();
  services.tasks.create({ title: 'A', status: 'todo' });
  services.tasks.create({ title: 'B', status: 'doing' });
  services.tasks.create({ title: 'C', status: 'todo' });
  const board = services.tasks.board();
  assert.equal(board.todo.length, 2);
  assert.equal(board.doing.length, 1);
});

test('case summary counts linked objects', async () => {
  const { services, store } = await setup();
  const kase = services.cases.create({ title: 'Resumo' });
  services.sources.create({ title: 'Fonte', caseIds: [kase.id] });
  store.insert('evidence', { title: 'Ev', originalName: 'e.txt', storedSha256: 'd'.repeat(64), mime: 'text/plain', size: 1, caseIds: [kase.id] });
  services.entities.create({ name: 'Ent', caseIds: [kase.id] });
  const summary = services.cases.summary(kase.id);
  assert.equal(summary.sources, 1);
  assert.equal(summary.evidence, 1);
  assert.equal(summary.entities, 1);
});

test('cannot delete an object that is still referenced', async () => {
  const { services, store } = await setup();
  const kase = services.cases.create({ title: 'Referenciado' });
  store.insert('evidence', { title: 'Ev', originalName: 'e.txt', storedSha256: 'e'.repeat(64), mime: 'text/plain', size: 1, caseIds: [kase.id] });
  assert.throws(() => services.cases.delete(kase.id), (err) => err.code === 'REF_IN_USE');
  services.cases.archive(kase.id);
  assert.equal(services.cases.get(kase.id).archivedAt != null, true);
});

test('canvas documents store structured nodes and edges', async () => {
  const { services } = await setup();
  const map = services.mindmaps.create({ title: 'Hipóteses', nodes: [{ id: 'n1', label: 'Raiz' }], edges: [] });
  const updated = services.mindmaps.update(map.id, { nodes: [{ id: 'n1', label: 'Raiz' }, { id: 'n2', label: 'Filho' }], edges: [{ from: 'n1', to: 'n2' }] });
  assert.equal(updated.nodes.length, 2);
  assert.equal(updated.edges[0].to, 'n2');
  const wb = services.whiteboards.create({ title: 'Quadro', elements: [{ id: 'e1', type: 'sticky', text: 'ideia' }] });
  assert.equal(services.whiteboards.get(wb.id).elements[0].type, 'sticky');
});
