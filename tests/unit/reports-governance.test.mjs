import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';
import { schemas } from '../../backend/src/domains/schemas.mjs';
import { AuditService } from '../../backend/src/audit/audit-service.mjs';
import { createDomainServices } from '../../backend/src/domains/crud-services.mjs';
import { ReportsService, REPORT_TEMPLATES } from '../../backend/src/reports/reports-service.mjs';
import { GovernanceService } from '../../backend/src/governance/governance-service.mjs';
import { DiagnosticsService } from '../../backend/src/diagnostics/diagnostics-service.mjs';
import { ObjectVault } from '../../backend/src/storage/object-vault.mjs';
import { createEncryptor, randomKey } from '../../backend/src/security/crypto.mjs';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-reports-'));
  const encryptor = createEncryptor(randomKey());
  const store = await DocumentStore.open({ dir, schemas, encryptor });
  const audit = new AuditService({ store, appVersion: '0.1.0-test' });
  const services = createDomainServices({ store, audit });
  const vault = new ObjectVault({ dir: path.join(dir, 'objects'), encryptor });
  const kase = services.cases.create({ title: 'Caso Relatório', status: 'in_analysis' });
  const source = services.sources.create({ title: 'Fonte Oficial', publisher: 'DOU', caseIds: [kase.id] });
  const evidence = store.insert('evidence', {
    title: 'Contrato assinado',
    originalName: 'contrato.pdf',
    storedSha256: 'f'.repeat(64),
    mime: 'application/pdf',
    size: 1234,
    sourceId: source.id,
    caseIds: [kase.id],
  });
  const entity = services.entities.create({ name: 'Aurora Ltda', type: 'company', caseIds: [kase.id] });
  const claim = services.claims.create({ text: 'O contrato foi assinado em 2020', classification: 'reported', caseIds: [kase.id] });
  services.claimEvidence.create({ claimId: claim.id, evidenceId: evidence.id, stance: 'supports', justification: 'assinatura visível' });
  const hypothesis = services.hypotheses.create({ title: 'H1: contrato válido', caseIds: [kase.id] });
  services.hypothesisEvidence.create({ hypothesisId: hypothesis.id, evidenceId: evidence.id, stance: 'favors', justification: 'documento original' });
  services.notes.create({ title: 'Nota com <script>alert(1)</script>', content: 'Conteúdo **sensível** <script>alert(1)</script>', caseIds: [kase.id] });
  const reports = new ReportsService({ store, audit, appVersion: '0.1.0-test' });
  const governance = new GovernanceService({ store, audit, services });
  const diagnostics = new DiagnosticsService({ store, audit, vault, appVersion: '0.1.0-test' });
  return { dir, store, services, reports, governance, diagnostics, kase, evidence, source, entity, claim, hypothesis };
}

test('generates a cited report snapshot and keeps it immutable', async () => {
  const { store, reports, kase } = await setup();
  const result = reports.generate({ caseId: kase.id, templateId: 'executive', title: 'Relatório Executivo' });
  assert.ok(result.report.id);
  assert.ok(result.snapshot.id);
  assert.ok(result.snapshot.content.includes('Contrato assinado'));
  assert.ok(result.snapshot.content.includes('[E1]'));
  assert.ok(result.snapshot.content.includes('[S1]'));
  assert.ok(result.snapshot.citationCount >= 2);
  assert.equal(result.snapshot.dataHash.length, 64);
  assert.equal(result.snapshot.manifestHash.length, 64);
  assert.equal(store.get('reports', result.report.id).lastSnapshotId, result.snapshot.id);
  // The service exposes no mutation for snapshots: issued reports never change.
  assert.equal(typeof reports.updateSnapshot, 'undefined');
  const before = store.get('report_snapshots', result.snapshot.id).content;
  store.update('cases', kase.id, { description: 'nova informação relevante' });
  const again = reports.generate({ caseId: kase.id, templateId: 'executive', title: 'Relatório Executivo 2' });
  assert.notEqual(again.snapshot.dataHash, result.snapshot.dataHash);
  assert.equal(store.get('report_snapshots', result.snapshot.id).content, before);
});

test('exports snapshots as markdown, html (safe) and json', async () => {
  const { reports, kase } = await setup();
  const { snapshot } = reports.generate({ caseId: kase.id, templateId: 'analytical', title: 'Analítico' });
  const md = reports.exportSnapshot(snapshot.id, 'markdown');
  assert.ok(md.includes('# '));
  const html = reports.exportSnapshot(snapshot.id, 'html');
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
  const json = JSON.parse(reports.exportSnapshot(snapshot.id, 'json'));
  assert.equal(json.snapshot.id, snapshot.id);
  assert.ok(Array.isArray(json.references));
});

test('all documented templates are registered and render', async () => {
  const { reports, kase } = await setup();
  assert.ok(REPORT_TEMPLATES.length >= 10);
  for (const template of REPORT_TEMPLATES) {
    const { snapshot } = reports.generate({ caseId: kase.id, templateId: template.id, title: `T-${template.id}` });
    assert.ok(snapshot.content.length > 100, template.id);
  }
  assert.throws(() => reports.generate({ caseId: kase.id, templateId: 'inexistente', title: 'X' }), (err) => err.code === 'VALIDATION');
});

test('governance lists expired objects and records reviewed decisions', async () => {
  const { governance, services, store, kase } = await setup();
  services.cases.update(kase.id, { retentionUntil: '2020-01-01T00:00:00Z' });
  const expired = governance.expiring({ now: '2026-01-01T00:00:00Z' });
  assert.ok(expired.some((item) => item.objectId === kase.id));
  const event = governance.review({
    objectCollection: 'cases',
    objectId: kase.id,
    decision: 'kept',
    justification: 'Caso ainda em análise; retenção estendida pelo responsável.',
  });
  assert.equal(event.decision, 'kept');
  assert.ok(store.list('audit_events', { filter: { action: 'retention.reviewed' } }).total >= 1);
  assert.throws(() => governance.review({ objectCollection: 'cases', objectId: kase.id, decision: 'deleted', justification: '' }), (err) => err.code === 'VALIDATION');
});

test('diagnostics reports health without leaking document content', async () => {
  const { diagnostics, services, store } = await setup();
  services.notes.create({ title: 'Segredo', content: 'SENHA-ULTRA-SECRETA-123' });
  const report = diagnostics.run();
  assert.equal(report.audit.ok, true);
  assert.equal(report.store.collections.notes >= 1, true);
  assert.equal(typeof report.vault.objects, 'number');
  assert.ok(report.encryption.atRest);
  const serialized = JSON.stringify(report);
  assert.ok(!serialized.includes('SENHA-ULTRA-SECRETA-123'));
  assert.ok(!serialized.includes('Segredo'));
  assert.equal(store.count('notes') >= 1, true);
});
