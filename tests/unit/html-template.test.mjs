import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHtml } from '../../frontend/src/ui/html.js';

// A fake createElement keeps the parser testable without React.
function fakeCreateElement(tag, props, ...children) {
  return { tag, props: props ?? {}, children };
}
const html = makeHtml(fakeCreateElement);
const Cta = ({ label }) => ({ tag: 'cta', props: {}, children: [label] });

test('renders a simple element with static and dynamic text', () => {
  const name = 'Aurora';
  const el = html`<h1 class="title">Caso ${name}</h1>`;
  assert.equal(el.tag, 'h1');
  assert.equal(el.props.class, 'title');
  assert.deepEqual(el.children, ['Caso ', 'Aurora']);
});

test('handles static, dynamic, quoted and boolean attributes', () => {
  const onClick = () => {};
  const el = html`<button type="button" disabled=${true} onClick=${onClick} data-x="a > b">ok</button>`;
  assert.equal(el.tag, 'button');
  assert.equal(el.props.type, 'button');
  assert.equal(el.props.disabled, true);
  assert.equal(el.props.onClick, onClick);
  assert.equal(el.props['data-x'], 'a > b');
});

test('supports components with <//> closing and self-closing component tags', () => {
  const el = html`<div><${Cta} label="Um" /><${Cta} label="Dois">extra<//></div>`;
  assert.equal(el.tag, 'div');
  assert.equal(el.children[0].tag, Cta);
  assert.equal(el.children[0].props.label, 'Um');
  assert.equal(el.children[1].props.label, 'Dois');
  assert.equal(el.children[1].children[0], 'extra');
});

test('supports fragments', () => {
  const el = html`<><span>a</span><span>b</span></>`;
  assert.ok(Array.isArray(el));
  assert.equal(el.length, 2);
});

test('resolves nested templates, arrays and skips null/false', () => {
  const items = ['x', 'y'];
  const el = html`<ul>${items.map((item) => html`<li key=${item}>${item}</li>`)}${null}${false}</ul>`;
  assert.equal(el.tag, 'ul');
  assert.equal(el.children.length, 2);
  assert.equal(el.children[0].tag, 'li');
  assert.equal(el.children[0].props.key, 'x');
});

test('keeps keys as props so React can reconcile lists', () => {
  const el = html`<div>${[1, 2].map((n) => html`<span key=${n}>${n}</span>`)}</div>`;
  assert.equal(el.children[0].props.key, 1);
  assert.equal(el.children[1].props.key, 2);
});

test('self-closing host elements and void elements do not swallow siblings', () => {
  const el = html`<div><img src="/a.png" /><br><span>depois</span></div>`;
  const tags = el.children.map((c) => (typeof c === 'string' ? c : c.tag));
  assert.deepEqual(tags.filter((t) => t !== '' && t !== '\n'), ['img', 'br', 'span']);
});

test('multiline templates with expressions in attributes work', () => {
  const width = 10;
  const el = html`<svg
      viewBox="0 0 ${width} ${width}"
      class="canvas"
    >
      <rect width=${width} />
    </svg>`;
  assert.equal(el.tag, 'svg');
  assert.equal(el.props.viewBox, '0 0 10 10');
  assert.equal(el.children.find((c) => c.tag === 'rect').props.width, 10);
});

test('object and function attribute values are passed through untouched', () => {
  const style = { color: 'red' };
  const fn = () => 1;
  const el = html`<div style=${style} onCustom=${fn}></div>`;
  assert.equal(el.props.style, style);
  assert.equal(el.props.onCustom, fn);
});

test('text values are not parsed as markup', () => {
  const injected = '<script>alert(1)</script>';
  const el = html`<p>${injected}</p>`;
  assert.deepEqual(el.children, [injected]);
});

test('numeric zero and empty string children are preserved', () => {
  const el = html`<p>${0}${''}</p>`;
  assert.deepEqual(el.children, [0, '']);
});
