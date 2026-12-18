/**
 * Wikilink grammar shared by the Markdown renderer and the notes indexer.
 *
 *   [[Nota]]                    note by title
 *   [[Nota#Seção|Alias]]        heading + alias
 *   [[entity:<uuid>]]           typed reference to a structured object
 */

const TYPED_PREFIXES = new Set(['note', 'entity', 'case', 'evidence', 'source', 'claim']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseWikilinks(text) {
  if (typeof text !== 'string') return [];
  const links = [];
  const re = /\[\[([^[\]\n]{1,500})\]\]/g;
  for (const match of text.matchAll(re)) {
    let inner = match[1].trim();
    if (!inner) continue;
    let alias = null;
    const pipe = inner.indexOf('|');
    if (pipe !== -1) {
      alias = inner.slice(pipe + 1).trim() || null;
      inner = inner.slice(0, pipe).trim();
    }
    let heading = null;
    const hash = inner.indexOf('#');
    if (hash !== -1) {
      heading = inner.slice(hash + 1).trim() || null;
      inner = inner.slice(0, hash).trim();
    }
    if (!inner) continue;
    let type = 'note';
    let target = inner;
    const colon = inner.indexOf(':');
    if (colon !== -1) {
      const prefix = inner.slice(0, colon).toLowerCase();
      if (TYPED_PREFIXES.has(prefix)) {
        type = prefix;
        target = inner.slice(colon + 1).trim();
        if (!target) continue;
      }
    }
    const targetId = UUID_RE.test(target) ? target : null;
    links.push({ raw: match[1].trim(), target, type, targetId, alias, heading });
  }
  return links;
}

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}
