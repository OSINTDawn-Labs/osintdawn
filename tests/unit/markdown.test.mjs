import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../../shared/markdown.mjs';

test('escapes raw HTML instead of rendering it', () => {
  const out = renderMarkdown('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>');
  assert.ok(out.includes('&lt;script&gt;'));
  assert.ok(!out.includes('<script>'));
  assert.ok(!out.includes('<img'));
});

test('blocks javascript: and data: links but keeps the text', () => {
  const out = renderMarkdown('[clique](javascript:alert(1)) [outro](data:text/html;base64,xx)');
  assert.ok(!out.includes('javascript:'));
  assert.ok(!out.includes('href="data:'));
  assert.ok(out.includes('clique'));
  assert.ok(out.includes('outro'));
});

test('does not make external http links clickable', () => {
  const out = renderMarkdown('[site](https://example.com/a?b=1)');
  assert.ok(!out.includes('href="https'));
  assert.ok(out.includes('site'));
});

test('allows only local links and images', () => {
  const out = renderMarkdown('[nota](#/notes/abc) [arquivo](/assets/doc.txt) ![local](/assets/brand/simbolo.webp) ![remota](https://evil.example/x.png)');
  assert.ok(out.includes('href="#/notes/abc"'));
  assert.ok(out.includes('href="/assets/doc.txt"'));
  assert.ok(out.includes('src="/assets/brand/simbolo.webp"'));
  assert.ok(!out.includes('evil.example'));
});

test('rejects path traversal in local asset urls', () => {
  const out = renderMarkdown('![x](/assets/../../etc/passwd)');
  assert.ok(!out.includes('src='));
});

test('renders core blocks', () => {
  const md = [
    '# Título',
    '',
    'Parágrafo com **negrito**, *itálico*, `código` e ~~riscado~~.',
    '',
    '- item um',
    '- item dois',
    '  - aninhado',
    '',
    '1. primeiro',
    '2. segundo',
    '',
    '- [ ] pendente',
    '- [x] feito',
    '',
    '> citação',
    '',
    '| Nome | Valor |',
    '|------|-------|',
    '| a    | 1     |',
    '',
    '```js',
    'const x = 1;',
    '```',
  ].join('\n');
  const out = renderMarkdown(md);
  assert.match(out, /<h1 id="titulo">/);
  assert.match(out, /<strong>negrito<\/strong>/);
  assert.match(out, /<em>itálico<\/em>/);
  assert.match(out, /<code>código<\/code>/);
  assert.match(out, /<s>riscado<\/s>/);
  assert.match(out, /<ul>/);
  assert.match(out, /<ol>/);
  assert.match(out, /<input type="checkbox" disabled/);
  assert.match(out, /<blockquote>/);
  assert.match(out, /<table>/);
  assert.match(out, /<th>Nome<\/th>/);
  assert.match(out, /<pre><code class="language-js">/);
});

test('renders wikilinks as non-executable targets', () => {
  const out = renderMarkdown('Ver [[Caso Aurora]] e [[entity:123e4567-e89b-12d3-a456-426614174000|Empresa X]].');
  assert.ok(out.includes('data-wikilink="Caso Aurora"'));
  assert.ok(out.includes('data-wikilink="entity:123e4567-e89b-12d3-a456-426614174000"'));
  assert.ok(out.includes('Empresa X'));
  assert.ok(!out.includes('<a href="entity:'));
});

test('escapes attribute injection attempts', () => {
  const out = renderMarkdown('[x](/a" onclick="alert(1)) [[a" onmouseover="x]]');
  assert.ok(!out.includes('onclick="alert'));
  assert.ok(!out.includes('onmouseover="x'));
});

test('handles empty and large-ish input without breaking', () => {
  assert.equal(renderMarkdown('').trim(), '');
  const big = Array.from({ length: 300 }, (_, i) => `linha ${i} com **destaque**`).join('\n\n');
  const out = renderMarkdown(big);
  assert.ok(out.includes('linha 299'));
});
