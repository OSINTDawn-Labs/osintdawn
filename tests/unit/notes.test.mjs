import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DocumentStore } from '../../backend/src/store/document-store.mjs';
import { schemas } from '../../backend/src/domains/schemas.mjs';
import { AuditService } from '../../backend/src/audit/audit-service.mjs';
import { NotesService } from '../../backend/src/domains/notes-service.mjs';

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-notes-'));
  const store = await DocumentStore.open({ dir, schemas });
  const audit = new AuditService({ store, appVersion: '0.1.0-test' });
  const notes = new NotesService({ store, audit });
  const entity = store.insert('entities', { name: 'Aurora Ltda', type: 'company' });
  const kase = store.insert('cases', { title: 'Caso Aurora' });
  return { store, notes, entity, kase };
}

test('creates notes, keeps versions and resolves links to notes', async () => {
  const { store, notes } = await setup();
  const alvo = notes.create({ title: 'Nota Alvo', content: 'conteúdo inicial' });
  const origem = notes.create({ title: 'Nota Origem', content: 'Veja [[Nota Alvo]] e [[Faltante]].' });
  const links = store.list('note_links', { filter: { fromNoteId: origem.id } }).items;
  assert.equal(links.length, 2);
  assert.equal(links.find((l) => l.targetRaw === 'Nota Alvo').targetId, alvo.id);
  assert.equal(links.find((l) => l.targetRaw === 'Nota Alvo').targetType, 'note');
  assert.equal(links.find((l) => l.targetRaw === 'Faltante').targetType, 'unknown');

  notes.update(origem.id, { content: 'agora só [[Nota Alvo]]' });
  const after = store.list('note_links', { filter: { fromNoteId: origem.id } }).items;
  assert.equal(after.length, 1);
  const versions = store.list('note_versions', { filter: { noteId: origem.id } }).items;
  assert.equal(versions.length, 1);
  assert.equal(versions[0].content, 'Veja [[Nota Alvo]] e [[Faltante]].');
});

test('backlinks point from target notes to origin notes', async () => {
  const { notes } = await setup();
  const alvo = notes.create({ title: 'Alvo' });
  const a = notes.create({ title: 'A', content: '[[Alvo]]' });
  const b = notes.create({ title: 'B', content: '[[Alvo|outro nome]]' });
  const backlinks = notes.backlinks(alvo.id);
  assert.deepEqual(backlinks.map((l) => l.noteTitle).sort(), ['A', 'B']);
  assert.equal(notes.backlinks(a.id).length, 0);
  void b;
});

test('typed links resolve to real objects and break when missing', async () => {
  const { store, notes, entity, kase } = await setup();
  const n = notes.create({
    title: 'Referências',
    content: `[[entity:${entity.id}]] [[case:${kase.id}]] [[entity:99999999-9999-4999-8999-999999999999]]`,
  });
  const links = store.list('note_links', { filter: { fromNoteId: n.id } }).items;
  const byRaw = Object.fromEntries(links.map((l) => [l.targetRaw, l]));
  assert.equal(byRaw[`entity:${entity.id}`].targetType, 'entity');
  assert.equal(byRaw[`entity:${entity.id}`].targetId, entity.id);
  assert.equal(byRaw[`case:${kase.id}`].targetType, 'case');
  assert.equal(byRaw[`entity:99999999-9999-4999-8999-999999999999`].targetType, 'unknown');
  const broken = notes.brokenLinks();
  assert.equal(broken.length, 1);
});

test('graph exposes notes and resolved links', async () => {
  const { notes } = await setup();
  const a = notes.create({ title: 'A' });
  notes.create({ title: 'B', content: '[[A]] [[C]]' });
  const graph = notes.graph();
  const ids = graph.nodes.map((n) => n.id);
  assert.ok(ids.includes(a.id));
  assert.ok(graph.nodes.some((n) => n.title === 'C' && n.resolved === false));
  assert.ok(graph.edges.some((e) => e.to === a.id));
});

test('tags are aggregated across notes', async () => {
  const { notes } = await setup();
  notes.create({ title: 'X', tags: ['osint', 'fonte'] });
  notes.create({ title: 'Y', tags: ['osint'] });
  const tags = notes.tagIndex();
  assert.deepEqual(tags.find((t) => t.name === 'osint'), { name: 'osint', count: 2 });
});

test('deleting a note removes its outgoing links', async () => {
  const { store, notes } = await setup();
  const alvo = notes.create({ title: 'Alvo' });
  const origem = notes.create({ title: 'Origem', content: '[[Alvo]]' });
  notes.remove(origem.id);
  assert.equal(store.list('note_links', { filter: { fromNoteId: origem.id } }).total, 0);
  assert.equal(notes.backlinks(alvo.id).length, 0);
});
