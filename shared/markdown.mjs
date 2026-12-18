/**
 * Escape-first Markdown renderer.
 *
 * Raw HTML is never passed through, only a small, explicit set of Markdown
 * constructs is rendered, and links/images must be local (no scheme, no
 * protocol-relative URL, no `..` traversal). External URLs are shown as plain
 * text, never as clickable links. This makes the renderer safe by construction
 * for untrusted notes and imported documents.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function isSafeLocalUrl(url) {
  if (!url) return false;
  const trimmed = url.trim();
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.split(/[/\\]/).includes('..')) return false;
  return true;
}

function renderLink(label, url) {
  const text = inline(label);
  if (!isSafeLocalUrl(url)) return `<span class="blocked-link">${text}</span>`;
  return `<a href="${escapeHtml(url)}">${text}</a>`;
}

function renderImage(alt, url) {
  if (!isSafeLocalUrl(url) || url.startsWith('#')) return `<span class="blocked-image">${escapeHtml(alt)}</span>`;
  return `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}" loading="lazy">`;
}

function renderWikilink(inner) {
  let content = inner.trim();
  if (!content) return '';
  let alias = null;
  const pipe = content.indexOf('|');
  if (pipe !== -1) {
    alias = content.slice(pipe + 1).trim() || null;
    content = content.slice(0, pipe).trim();
  }
  let heading = null;
  const hash = content.indexOf('#');
  if (hash !== -1) {
    heading = content.slice(hash + 1).trim() || null;
    content = content.slice(0, hash).trim();
  }
  const label = alias ?? content;
  const headingAttr = heading ? ` data-heading="${escapeHtml(heading)}"` : '';
  return `<span class="wikilink" data-wikilink="${escapeHtml(content)}"${headingAttr} role="link" tabindex="0">${escapeHtml(label)}</span>`;
}

/** Inline formatting. Operates on raw text and escapes every literal chunk. */
export function inline(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);

    if (rest[0] === '\\' && rest[1]) {
      out += escapeHtml(rest[1]);
      i += 2;
      continue;
    }
    if (rest[0] === '`') {
      const end = rest.indexOf('`', 1);
      if (end !== -1) {
        out += `<code>${escapeHtml(rest.slice(1, end))}</code>`;
        i += end + 1;
        continue;
      }
    }
    if (rest.startsWith('![')) {
      const m = /^!\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest);
      if (m) {
        out += renderImage(m[1], m[2]);
        i += m[0].length;
        continue;
      }
    }
    if (rest.startsWith('[[')) {
      const end = rest.indexOf(']]');
      if (end !== -1) {
        out += renderWikilink(rest.slice(2, end));
        i += end + 2;
        continue;
      }
    }
    if (rest[0] === '[') {
      const m = /^\[([^\]]*)\]\(([^)\s]+)\)/.exec(rest);
      if (m) {
        out += renderLink(m[1], m[2]);
        i += m[0].length;
        continue;
      }
    }
    if (rest.startsWith('**')) {
      const end = rest.indexOf('**', 2);
      if (end > 2) {
        out += `<strong>${inline(rest.slice(2, end))}</strong>`;
        i += end + 2;
        continue;
      }
    }
    if (rest.startsWith('~~')) {
      const end = rest.indexOf('~~', 2);
      if (end > 2) {
        out += `<s>${inline(rest.slice(2, end))}</s>`;
        i += end + 2;
        continue;
      }
    }
    if (rest[0] === '*') {
      const end = rest.indexOf('*', 1);
      if (end > 1) {
        out += `<em>${inline(rest.slice(1, end))}</em>`;
        i += end + 1;
        continue;
      }
    }
    if (rest[0] === '_' && !/[A-Za-z0-9]/.test(text[i - 1] ?? '') && /[^\s_]/.test(rest[1] ?? '')) {
      const end = rest.indexOf('_', 1);
      if (end > 1 && !/[A-Za-z0-9]/.test(rest[end + 1] ?? '')) {
        out += `<em>${inline(rest.slice(1, end))}</em>`;
        i += end + 1;
        continue;
      }
    }
    out += escapeHtml(rest[0]);
    i += 1;
  }
  return out;
}

function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'secao';
}

function isTableSeparator(line) {
  if (!line || !line.includes('-') || !line.includes('|')) return false;
  const cells = line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|');
  return cells.length > 0 && cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c));
}

function splitRow(line) {
  return line.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());
}

function startsBlock(line, next) {
  return (
    !line.trim() ||
    /^```/.test(line) ||
    /^#{1,6}\s/.test(line) ||
    /^>\s?/.test(line) ||
    /^\s*([-*+]|\d+[.)])\s+/.test(line) ||
    /^\s*([-*_])(\s*\1){2,}\s*$/.test(line) ||
    (line.includes('|') && isTableSeparator(next))
  );
}

function renderList(items) {
  function renderGroup(start, indent) {
    const ordered = items[start].ordered;
    let html = ordered ? '<ol>' : '<ul>';
    let idx = start;
    while (idx < items.length && items[idx].indent >= indent) {
      const item = items[idx];
      if (item.indent > indent) {
        const [sub, next] = renderGroup(idx, item.indent);
        html += sub;
        idx = next;
        continue;
      }
      if (item.ordered !== ordered) break;
      let content = item.text;
      let checkbox = '';
      const cm = /^\[( |x|X)\]\s+/.exec(content);
      if (cm) {
        checkbox = `<input type="checkbox" disabled${cm[1] !== ' ' ? ' checked' : ''}> `;
        content = content.slice(cm[0].length);
      }
      let nested = '';
      let next = idx + 1;
      if (next < items.length && items[next].indent > indent) {
        const [sub, after] = renderGroup(next, items[next].indent);
        nested = sub;
        next = after;
      }
      html += `<li>${checkbox}${inline(content)}${nested}</li>`;
      idx = next;
    }
    html += ordered ? '</ol>' : '</ul>';
    return [html, idx];
  }
  if (items.length === 0) return '';
  return renderGroup(0, items[0].indent)[0];
}

export function renderMarkdown(text) {
  if (typeof text !== 'string' || !text.trim()) return '';
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }

    const fence = /^```([a-zA-Z0-9_+-]*)\s*$/.exec(line);
    if (fence) {
      const lang = fence[1];
      const body = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        body.push(lines[i]);
        i += 1;
      }
      i += 1; // closing fence (or EOF)
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      out.push(`<pre><code${cls}>${escapeHtml(body.join('\n'))}</code></pre>`);
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const content = heading[2].trim();
      out.push(`<h${level} id="${slugify(content)}">${inline(content)}</h${level}>`);
      i += 1;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push('<hr>');
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoted.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      out.push(`<blockquote>${renderMarkdown(quoted.join('\n'))}</blockquote>`);
      continue;
    }

    if (line.includes('|') && isTableSeparator(lines[i + 1])) {
      const header = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      const th = header.map((c) => `<th>${inline(c)}</th>`).join('');
      const tb = rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('');
      out.push(`<table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table>`);
      continue;
    }

    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const items = [];
      while (i < lines.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (!m) break;
        items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), text: m[3] });
        i += 1;
      }
      out.push(renderList(items));
      continue;
    }

    const paragraph = [line];
    i += 1;
    while (i < lines.length && !startsBlock(lines[i], lines[i + 1])) {
      paragraph.push(lines[i]);
      i += 1;
    }
    out.push(`<p>${paragraph.map((l) => inline(l.trim())).join(' ')}</p>`);
  }
  return out.join('\n');
}
