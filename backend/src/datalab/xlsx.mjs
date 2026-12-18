import { unzipSync, zipSync } from 'fflate';
import { XMLParser } from 'fast-xml-parser';

/**
 * Minimal, hardened OOXML spreadsheet reader/writer.
 *
 * Reader protections: archive size limits (zip bombs), no DTD/entities (XXE),
 * only the OOXML parts it needs. Formulas are never evaluated; cached values
 * and inline strings are read as text.
 */

const DEFAULT_LIMITS = { maxTotalSize: 200 * 1024 * 1024, maxEntrySize: 100 * 1024 * 1024 };

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function columnName(index) {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function columnIndex(ref) {
  const letters = /^([A-Z]+)/.exec(String(ref ?? ''))?.[1];
  if (!letters) return 0;
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function cellXml(value, ref) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
  if (typeof value === 'boolean') return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
  return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function sheetXml(rows) {
  const body = rows
    .map((row, r) => {
      const cells = row.map((value, c) => cellXml(value, `${columnName(c)}${r + 1}`)).join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

export function writeXlsx(sheets) {
  if (!Array.isArray(sheets) || sheets.length === 0) throw new Error('Nenhuma aba para exportar.');
  const files = {};
  const sheetFiles = sheets.map((sheet, i) => {
    const name = `xl/worksheets/sheet${i + 1}.xml`;
    files[name] = sheetXml(sheet.rows ?? []);
    return { name: sheet.name ?? `Aba ${i + 1}`, file: `worksheets/sheet${i + 1}.xml` };
  });
  const overrides = sheets
    .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('');
  files['[Content_Types].xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${overrides}</Types>`;
  files['_rels/.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  files['xl/workbook.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetFiles.map((s, i) => `<sheet name="${escapeXml(s.name).slice(0, 31)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetFiles.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="${s.file}"/>`).join('')}</Relationships>`;
  const zipped = zipSync(
    Object.fromEntries(Object.entries(files).map(([name, content]) => [name, new TextEncoder().encode(content)])),
    { level: 6 },
  );
  return Buffer.from(zipped);
}

function asArray(value) {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? value : [value];
}

function parseXml(text) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('XML com DTD/entidades não é aceito.');
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', parseTagValue: false, trimValues: false });
  return parser.parse(text);
}

function textOf(node) {
  if (node === undefined || node === null) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object') {
    if (node['#text'] !== undefined) return String(node['#text']);
    if (node.t !== undefined) return textOf(node.t);
    if (node.r !== undefined) return asArray(node.r).map((run) => textOf(run.t)).join('');
  }
  return '';
}

export function readXlsx(buffer, limits = {}) {
  const { maxTotalSize, maxEntrySize } = { ...DEFAULT_LIMITS, ...limits };
  let files;
  try {
    let total = 0;
    files = unzipSync(new Uint8Array(buffer), {
      filter(file) {
        if (file.originalSize > maxEntrySize) throw new Error('Entrada do arquivo excede o limite permitido.');
        total += file.originalSize;
        if (total > maxTotalSize) throw new Error('Arquivo compactado excede o limite de expansão.');
        return /^(xl\/|\[Content_Types\]|_rels\/)/.test(file.name) && !file.name.endsWith('/');
      },
    });
  } catch (err) {
    if (/limite/i.test(err.message)) throw err;
    throw new Error('Arquivo XLSX inválido ou corrompido.');
  }
  const decoder = new TextDecoder('utf-8');
  const read = (name) => (files[name] ? decoder.decode(files[name]) : null);
  const workbookXml = read('xl/workbook.xml');
  if (!workbookXml) throw new Error('Arquivo XLSX inválido: workbook ausente.');
  const workbook = parseXml(workbookXml);
  const relsXml = read('xl/_rels/workbook.xml.rels');
  const rels = relsXml ? asArray(parseXml(relsXml).Relationships?.Relationship) : [];
  const relMap = new Map(rels.map((r) => [r['@_Id'], r['@_Target']]));
  const sharedXml = read('xl/sharedStrings.xml');
  const shared = sharedXml ? asArray(parseXml(sharedXml).sst?.si).map(textOf) : [];
  const sheets = [];
  for (const sheet of asArray(workbook.workbook?.sheets?.sheet)) {
    const target = relMap.get(sheet['@_r:id']);
    if (!target) continue;
    const xml = read(`xl/${String(target).replace(/^\//, '')}`);
    if (!xml) continue;
    const parsed = parseXml(xml);
    const rows = [];
    for (const row of asArray(parsed.worksheet?.sheetData?.row)) {
      const cells = [];
      for (const cell of asArray(row.c)) {
        const index = columnIndex(cell['@_r']);
        const type = cell['@_t'];
        let value = '';
        if (type === 's') value = shared[Number(cell.v)] ?? '';
        else if (type === 'inlineStr') value = textOf(cell.is);
        else if (type === 'b') value = cell.v === '1' || cell.v === 1;
        else if (type === 'str') value = textOf(cell.v);
        else if (cell.v !== undefined) value = Number.isNaN(Number(cell.v)) ? textOf(cell.v) : Number(cell.v);
        cells[index] = value;
      }
      for (let i = 0; i < cells.length; i += 1) if (cells[i] === undefined) cells[i] = '';
      while (cells.length && cells[cells.length - 1] === '') cells.pop();
      rows.push(cells);
    }
    sheets.push({ name: sheet['@_name'], rows });
  }
  if (sheets.length === 0) throw new Error('Arquivo XLSX sem abas legíveis.');
  return sheets;
}
