/**
 * Tabular parsing and export with CSV formula-injection neutralization.
 * Own, dependency-free implementation (RFC 4180 state machine).
 */

export function detectDelimiter(text) {
  const firstLine = String(text ?? '').split(/\r?\n/).find((l) => l.trim()) ?? '';
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = 0;
  for (const candidate of candidates) {
    let count = 0;
    let inQuotes = false;
    for (const ch of firstLine) {
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes && ch === candidate) count += 1;
    }
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

export function parseDelimited(text, delimiter = ',') {
  let src = String(text ?? '');
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') inQuotes = true;
    else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

/** Turns a matrix into objects keyed by a normalized header row. */
export function rowsToObjects(rows, { mapping = null } = {}) {
  if (!rows.length) return { columns: [], objects: [], issues: [] };
  const issues = [];
  const seen = new Map();
  const headers = rows[0].map((raw, i) => {
    let name = String(raw ?? '').trim() || `coluna_${i + 1}`;
    const count = seen.get(name) ?? 0;
    seen.set(name, count + 1);
    if (count > 0) name = `${name}_${count + 1}`;
    return mapping?.[name] ?? mapping?.[raw] ?? name;
  });
  const objects = [];
  rows.slice(1).forEach((row, index) => {
    if (row.every((cell) => String(cell ?? '').trim() === '')) return;
    if (row.length !== headers.length) {
      issues.push({ row: index + 2, kind: 'column_count', expected: headers.length, got: row.length });
    }
    const obj = {};
    headers.forEach((header, i) => {
      obj[header] = row[i] ?? '';
    });
    objects.push(obj);
  });
  return { columns: headers, objects, issues };
}

/**
 * Escapes one CSV cell and neutralizes spreadsheet formula injection:
 * cells starting with `= + - @`, tab or CR are prefixed with an apostrophe so
 * spreadsheet applications treat them as text.
 */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\n\r]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function exportCsv(rows, { columns = null } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) return '';
  const isObject = !Array.isArray(list[0]);
  const headers = columns ?? (isObject ? Object.keys(list[0]) : list[0].map((_, i) => `coluna_${i + 1}`));
  const lines = [];
  if (isObject) lines.push(headers.map(csvCell).join(','));
  for (const row of list) {
    const values = isObject ? headers.map((h) => row[h]) : row;
    lines.push(values.map(csvCell).join(','));
  }
  return `${lines.join('\n')}\n`;
}

/** Stable fingerprint of a row object, used for duplicate detection. */
export function rowFingerprint(obj) {
  return JSON.stringify(Object.entries(obj).map(([k, v]) => [k, String(v ?? '')]));
}
