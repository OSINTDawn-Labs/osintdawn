import path from 'node:path';

/**
 * Content inspection for imported files. The extension is never trusted:
 * the detected type comes from magic bytes and content structure. Parsing is
 * only allowed for formats whose parser is implemented and safe.
 */

const MAGIC = [
  { bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], mime: 'image/png', family: 'png' },
  { bytes: [0xff, 0xd8, 0xff], mime: 'image/jpeg', family: 'jpeg' },
  { bytes: [0x25, 0x50, 0x44, 0x46, 0x2d], mime: 'application/pdf', family: 'pdf' },
  { bytes: [0x50, 0x4b, 0x03, 0x04], mime: 'application/zip', family: 'zip' },
  { bytes: [0x1f, 0x8b], mime: 'application/gzip', family: 'gzip' },
  { bytes: [0x7f, 0x45, 0x4c, 0x46], mime: 'application/x-elf', family: 'executable' },
  { bytes: [0x4d, 0x5a], mime: 'application/x-msdownload', family: 'executable' },
];

const EXTENSION_FAMILIES = {
  '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg', '.webp': 'webp', '.pdf': 'pdf',
  '.txt': 'text', '.md': 'markdown', '.csv': 'csv', '.tsv': 'tsv', '.json': 'json',
  '.jsonl': 'jsonl', '.xml': 'xml', '.xlsx': 'zip', '.docx': 'zip', '.odt': 'zip',
  '.zip': 'zip', '.mp3': 'audio', '.mp4': 'video', '.wav': 'audio', '.ogg': 'audio',
};

const PARSEABLE = new Set(['text', 'markdown', 'csv', 'tsv', 'json', 'jsonl', 'xml']);

function startsWith(buf, bytes) {
  return buf.length >= bytes.length && bytes.every((b, i) => buf[i] === b);
}

function isMostlyText(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  if (sample.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: true });
    return true;
  } catch {
    return false;
  }
}

function looksLikeJson(text) {
  const t = text.trim();
  if (!(t.startsWith('{') || t.startsWith('['))) return false;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
}

function looksLikeJsonl(text) {
  const lines = text.trim().split(/\r?\n/).slice(0, 5).filter(Boolean);
  if (lines.length === 0) return false;
  return lines.every((line) => {
    try {
      const v = JSON.parse(line);
      return v !== null && typeof v === 'object';
    } catch {
      return false;
    }
  });
}

function delimiterConsistency(text, delimiter) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  if (lines.length < 2) return false;
  const counts = lines.map((l) => l.split(delimiter).length);
  return counts[0] >= 2 && counts.every((c) => c === counts[0]);
}

/**
 * @returns {{mime: string, family: string, parseAllowed: boolean, warnings: string[]}}
 */
export function inspectBuffer(buffer, originalName = '', declaredMime = '') {
  const buf = Buffer.from(buffer);
  const warnings = [];
  let mime = 'application/octet-stream';
  let family = 'binary';

  if (startsWith(buf, [0x52, 0x49, 0x46, 0x46]) && buf.subarray(8, 12).toString() === 'WEBP') {
    mime = 'image/webp';
    family = 'webp';
  } else {
    const hit = MAGIC.find((m) => startsWith(buf, m.bytes));
    if (hit) {
      mime = hit.mime;
      family = hit.family;
    } else if (isMostlyText(buf)) {
      const text = buf.toString('utf8');
      if (looksLikeJson(text)) {
        mime = 'application/json';
        family = 'json';
      } else if (looksLikeJsonl(text)) {
        mime = 'application/x-ndjson';
        family = 'jsonl';
      } else if (text.trimStart().startsWith('<')) {
        mime = 'application/xml';
        family = 'xml';
      } else if (delimiterConsistency(text, '\t')) {
        mime = 'text/tab-separated-values';
        family = 'tsv';
      } else if (delimiterConsistency(text, ',')) {
        mime = 'text/csv';
        family = 'csv';
      } else if (path.extname(originalName).toLowerCase() === '.md') {
        mime = 'text/markdown';
        family = 'markdown';
      } else {
        mime = 'text/plain';
        family = 'text';
      }
    }
  }

  const declaredFamily = EXTENSION_FAMILIES[path.extname(originalName).toLowerCase()];
  if (declaredFamily && family !== 'binary' && declaredFamily !== family) {
    warnings.push(
      `O tipo detectado (${mime}) diverge da extensão/declaração (${declaredMime || path.extname(originalName)}). O conteúdo detectado prevalece.`,
    );
  } else if (declaredMime && declaredMime !== mime && family !== 'binary') {
    warnings.push(`MIME declarado (${declaredMime}) diverge do detectado (${mime}).`);
  }
  if (family === 'executable') {
    warnings.push('Arquivo executável detectado. Será preservado como evidência, nunca executado ou aberto.');
  }
  if (family === 'zip') {
    warnings.push('Contêiner compactado: será tratado com limites de expansão antes de qualquer leitura.');
  }

  return { mime, family, parseAllowed: PARSEABLE.has(family), warnings };
}

export function sanitizeFileName(name, fallback = 'arquivo') {
  const base = path.basename(String(name ?? '').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200);
  return cleaned || fallback;
}
