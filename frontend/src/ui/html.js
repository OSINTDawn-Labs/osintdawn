import React from 'react';

/**
 * Own, MIT implementation of a tagged-template element builder (the `htm`
 * library we evaluated is Apache-2.0 and therefore rejected by the license
 * policy). It supports exactly the dialect used by OSINTDawn:
 *
 *   <div class="x">texto ${valor}</div>
 *   <${Component} prop=${x}>filhos<//>
 *   <${Icon} name="x" />
 *   <>fragmento</>
 *   <br>  (elementos vazios)
 *
 * Values are passed to React as values, never parsed as markup, so injected
 * strings cannot become elements.
 */

const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const MARK = '\u0000';
const RAW = Symbol('osintdawn.raw');

function materialize(strings, values) {
  let source = '';
  strings.forEach((part, i) => {
    source += part;
    if (i < values.length) source += `${MARK}${i}${MARK}`;
  });
  return source;
}

function readValueIndex(source, index) {
  const end = source.indexOf(MARK, index + 1);
  if (end === -1) throw new Error('Template malformado: marcador de valor sem fechamento.');
  return { valueIndex: Number(source.slice(index + 1, end)), next: end + 1 };
}

function resolveChunk(raw, values) {
  if (!raw.includes(MARK)) return raw;
  const parts = [];
  let last = 0;
  let start = raw.indexOf(MARK);
  while (start !== -1) {
    const end = raw.indexOf(MARK, start + 1);
    if (end === -1) break;
    if (start > last) parts.push(raw.slice(last, start));
    parts.push(values[Number(raw.slice(start + 1, end))]);
    last = end + 1;
    start = raw.indexOf(MARK, last);
  }
  if (last < raw.length) parts.push(raw.slice(last));
  return parts;
}

function attributeValue(raw, values) {
  const resolved = resolveChunk(raw, values);
  if (!Array.isArray(resolved)) return resolved;
  if (resolved.length === 1) return resolved[0];
  return resolved.map((part) => String(part)).join('');
}

function isTagStart(source, index) {
  const next = source[index + 1];
  if (next === undefined) return false;
  return next === MARK || next === '/' || next === '>' || /[A-Za-z]/.test(next);
}

function parseTag(source, start, values, stack) {
  let i = start + 1;
  if (source[i] === '/') {
    i += 1;
    if (source[i] === '/') i += 1;
    while (i < source.length && source[i] !== '>') i += 1;
    i += 1;
    if (stack.length > 1) stack.pop();
    return i;
  }

  let tag;
  if (source[i] === MARK) {
    const { valueIndex, next } = readValueIndex(source, i);
    tag = values[valueIndex];
    i = next;
  } else {
    let name = '';
    while (i < source.length && !/[\s/>]/.test(source[i])) name += source[i++];
    tag = name;
  }

  const props = {};
  let selfClosing = false;
  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) i += 1;
    if (source[i] === '>') {
      i += 1;
      break;
    }
    if (source[i] === '/' && source[i + 1] === '>') {
      selfClosing = true;
      i += 2;
      break;
    }
    if (source[i] === '<') break;
    let name = '';
    while (i < source.length && !/[\s=/>]/.test(source[i])) name += source[i++];
    while (i < source.length && /\s/.test(source[i])) i += 1;
    let value = true;
    if (source[i] === '=') {
      i += 1;
      while (i < source.length && /\s/.test(source[i])) i += 1;
      if (source[i] === '"' || source[i] === "'") {
        const quote = source[i];
        i += 1;
        let raw = '';
        while (i < source.length && source[i] !== quote) raw += source[i++];
        i += 1;
        value = attributeValue(raw, values);
      } else {
        let raw = '';
        while (i < source.length && !/[\s>]/.test(source[i])) {
          if (source[i] === '/' && source[i + 1] === '>') break;
          raw += source[i++];
        }
        value = attributeValue(raw, values);
      }
    }
    if (name) props[name] = value;
  }

  const node = { [RAW]: true, tag, props, children: [] };
  stack[stack.length - 1].children.push(node);
  const isVoid = typeof tag === 'string' && VOID_ELEMENTS.has(tag.toLowerCase());
  if (!selfClosing && !isVoid) stack.push(node);
  return i;
}

function resolveText(text, values) {
  const resolved = resolveChunk(text, values);
  if (!Array.isArray(resolved)) return [resolved];
  const out = [];
  for (const part of resolved) {
    if (Array.isArray(part)) out.push(...part.flat());
    else out.push(part);
  }
  return out;
}

function finalize(children, createElement, Fragment) {
  const out = [];
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === true) continue;
    if (Array.isArray(child)) {
      out.push(...finalize(child, createElement, Fragment));
      continue;
    }
    if (typeof child === 'object' && child && child[RAW]) {
      const kids = finalize(child.children, createElement, Fragment);
      if (child.tag === '') {
        if (Fragment) out.push(createElement(Fragment, null, ...kids));
        else out.push(...kids);
      } else {
        out.push(createElement(child.tag, child.props, ...kids));
      }
      continue;
    }
    out.push(child);
  }
  return out;
}

export function makeHtml(createElement, Fragment = null) {
  return function html(strings, ...values) {
    const source = materialize(strings, values);
    const root = { children: [] };
    const stack = [root];
    let text = '';
    let i = 0;
    const flush = () => {
      if (!text) return;
      const resolved = resolveText(text, values);
      stack[stack.length - 1].children.push(...resolved);
      text = '';
    };
    while (i < source.length) {
      if (source[i] === '<' && isTagStart(source, i)) {
        flush();
        i = parseTag(source, i, values, stack);
      } else {
        text += source[i];
        i += 1;
      }
    }
    flush();
    const result = finalize(root.children, createElement, Fragment);
    return result.length === 1 ? result[0] : result;
  };
}

export const html = makeHtml(React.createElement, React.Fragment);
