import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';
import { schemas } from '../../backend/src/domains/schemas.mjs';
import { SearchService } from '../../backend/src/search/search-service.mjs';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-search-'));
  const store = await DocumentStore.open({ dir, schemas });
  const kase = store.insert('cases', { title: 'Operação Aurora', description: 'Investigação sobre relatório financeiro', status: 'in_analysis' });
  const entity = store.insert('entities', { name: 'Aurora Ltda', type: 'company', description: 'Empresa citada' });
  store.insert('notes', {
    title: 'Nota sobre evidência',
    content: 'A cadeia de custódia é importante. Evidência confidencial em análise.',
    tags: ['osint', 'custodia'],
  });
  store.insert('notes', { title: 'Segunda nota', content: 'aurora aurora aurora repetida', tags: ['osint'] });
  store.insert('evidence', {
    title: 'Documento PDF recebido',
    originalName: 'relatorio.pdf',
    storedSha256: 'a'.repeat(64),
    mime: 'application/pdf',
    size: 100,
    caseIds: [kase.id],
  });
  store.insert('sources', { title: 'Relatório anual', publisher: 'Banco Central' });
  const search = new SearchService({ store });
  search.rebuild();
  return { store, search, kase, entity };
}

test('finds accented Portuguese content without accents and case-insensitively', async () => {
  const { search } = await setup();
  const r = search.query('evidencia');
  assert.ok(r.results.some((x) => x.title === 'Nota sobre evidência'));
  assert.ok(search.query('EVIDÊNCIA').results.length >= 1);
});

test('supports quoted phrases', async () => {
  const { search } = await setup();
  const r = search.query('"cadeia de custodia"');
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].title, 'Nota sobre evidência');
  assert.equal(search.query('"custodia de cadeia"').results.length, 0);
});

test('AND is the default and OR groups work', async () => {
  const { search } = await setup();
  assert.ok(search.query('aurora relatorio').results.length >= 1);
  assert.equal(search.query('aurora inexistentetermo').results.length, 0);
  const or = search.query('aurora OR banco');
  assert.ok(or.results.some((r) => r.title === 'Operação Aurora'));
  assert.ok(or.results.some((r) => r.title === 'Relatório anual'));
});

test('supports negation and prefix matching', async () => {
  const { search } = await setup();
  const neg = search.query('aurora -repetida');
  assert.ok(neg.results.every((r) => r.title !== 'Segunda nota'));
  assert.ok(neg.results.some((r) => r.title === 'Operação Aurora'));
  const prefix = search.query('evid*');
  assert.ok(prefix.results.length >= 1);
});

test('filters by collection, status, case, hash and tag', async () => {
  const { search, kase } = await setup();
  assert.ok(search.query('type:cases aurora').results.every((r) => r.collection === 'cases'));
  assert.ok(search.query('status:in_analysis').results.some((r) => r.collection === 'cases'));
  assert.ok(search.query(`case:${kase.id}`).results.some((r) => r.title === 'Documento PDF recebido'));
  assert.ok(search.query(`hash:${'a'.repeat(64)}`).results.some((r) => r.title === 'Documento PDF recebido'));
  assert.equal(search.query('tag:osint').results.length, 2);
  assert.equal(search.query('tag:inexistente').results.length, 0);
});

test('results carry a snippet around the match', async () => {
  const { search } = await setup();
  const [first] = search.query('custodia').results;
  assert.ok(first.snippet.includes('custódia') || first.snippet.toLowerCase().includes('custodia'));
  assert.ok(first.snippet.length <= 200);
});

test('ranks more relevant documents first and reindexes on demand', async () => {
  const { store, search } = await setup();
  const [first] = search.query('aurora').results;
  // A title match outranks body-only repetition by design.
  assert.equal(first.title, 'Aurora Ltda');
  store.insert('notes', { title: 'Nota nova', content: 'termo-unico-recente' });
  assert.equal(search.query('termo-unico-recente').results.length, 0);
  search.rebuild();
  assert.equal(search.query('termo-unico-recente').results.length, 1);
  assert.equal(search.stats().documents >= 5, true);
});

test('empty or invalid queries are safe', async () => {
  const { search } = await setup();
  assert.deepEqual(search.query('').results, []);
  assert.deepEqual(search.query('   ').results, []);
  assert.doesNotThrow(() => search.query('"" OR OR ::: --'));
});
