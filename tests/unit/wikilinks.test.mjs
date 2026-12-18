import test from 'node:test';
import assert from 'node:assert/strict';
import { parseWikilinks } from '../../shared/wikilinks.mjs';

test('parses plain note links, aliases, headings and typed links', () => {
  const links = parseWikilinks(
    'Ver [[Caso Aurora]], [[Caso Aurora#Cronologia|linha do tempo]], [[entity:123e4567-e89b-12d3-a456-426614174000]] e [[evidence:abc|E1]].',
  );
  assert.equal(links.length, 4);
  assert.deepEqual(links[0], { raw: 'Caso Aurora', target: 'Caso Aurora', type: 'note', targetId: null, alias: null, heading: null });
  assert.equal(links[1].heading, 'Cronologia');
  assert.equal(links[1].alias, 'linha do tempo');
  assert.equal(links[2].type, 'entity');
  assert.equal(links[2].targetId, '123e4567-e89b-12d3-a456-426614174000');
  assert.equal(links[3].type, 'evidence');
});

test('ignores malformed or empty links', () => {
  assert.equal(parseWikilinks('[[]] [[   ]] [não é link] [[fechado').length, 0);
});

test('deduplicates nothing and preserves order', () => {
  const links = parseWikilinks('[[B]] [[A]] [[B]]');
  assert.deepEqual(links.map((l) => l.target), ['B', 'A', 'B']);
});
