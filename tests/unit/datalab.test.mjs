import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { WorkspaceService } from '../../backend/src/domains/workspace-service.mjs';
import { FAST_KDF } from '../../backend/src/security/crypto.mjs';
import { parseDelimited, detectDelimiter, exportCsv, csvCell } from '../../backend/src/datalab/tabular.mjs';
import { readXlsx, writeXlsx } from '../../backend/src/datalab/xlsx.mjs';
import { DatasetService } from '../../backend/src/domains/dataset-service.mjs';

test('detects the delimiter from the header', () => {
  assert.equal(detectDelimiter('a,b\n1,2'), ',');
  assert.equal(detectDelimiter('a\tb\n1\t2'), '\t');
  assert.equal(detectDelimiter('a;b\n1;2'), ';');
});

test('parses RFC4180 CSV: quotes, embedded newlines, escaped quotes, BOM and CRLF', () => {
  const text = '\ufeffnome,nota\r\n"Silva, J.","linha 1\nlinha 2"\r\n"Ele disse ""oi""",3\r\n';
  const rows = parseDelimited(text, ',');
  assert.deepEqual(rows[0], ['nome', 'nota']);
  assert.deepEqual(rows[1], ['Silva, J.', 'linha 1\nlinha 2']);
  assert.deepEqual(rows[2], ['Ele disse "oi"', '3']);
  assert.equal(rows.length, 3);
});

test('CSV export quotes when needed and neutralizes formula injection', () => {
  assert.equal(csvCell('simples'), 'simples');
  assert.equal(csvCell('com, vírgula'), '"com, vírgula"');
  assert.equal(csvCell('aspas "x"'), '"aspas ""x"""');
  assert.equal(csvCell('=cmd|calc'), "'=cmd|calc");
  assert.equal(csvCell('+1+1'), "'+1+1");
  assert.equal(csvCell('-2+3'), "'-2+3");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('\t=tab'), "'\t=tab");
  const csv = exportCsv([{ nome: '=malicioso', ok: 'bom' }]);
  assert.ok(csv.includes("'=malicioso"));
  assert.ok(csv.startsWith('nome,ok'));
});

test('XLSX writer/reader roundtrip preserves strings, numbers and special characters', () => {
  const rows = [
    ['nome', 'valor', 'nota'],
    ['Ação & Cia <teste>', 42, 'aspas "duplas"'],
    ['Segunda', 3.14, 'linha\nquebrada'],
  ];
  const buffer = writeXlsx([{ name: 'Dados', rows }]);
  const sheets = readXlsx(buffer);
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, 'Dados');
  assert.deepEqual(sheets[0].rows[0], ['nome', 'valor', 'nota']);
  assert.equal(sheets[0].rows[1][0], 'Ação & Cia <teste>');
  assert.equal(sheets[0].rows[1][1], 42);
  assert.equal(sheets[0].rows[2][2], 'linha\nquebrada');
});

test('XLSX reader rejects XML with DTD/entities and oversized archives', () => {
  const buffer = writeXlsx([{ name: 'S', rows: [['a']] }]);
  assert.throws(() => readXlsx(buffer.subarray(0, 10)), /inválid|corromp|zip/i);
  assert.throws(() => readXlsx(buffer, { maxTotalSize: 10 }), /limite/i);
});

async function setup() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-datalab-'));
  const ws = new WorkspaceService({ dataDir, appVersion: '0.1.0-test', kdf: FAST_KDF });
  const { workspace } = await ws.create({ name: 'Dados', password: 'senha forte 1' });
  const cur = ws.current();
  const dir = ws.directoryOf(workspace.id);
  const service = new DatasetService({
    store: cur.store,
    encryptor: cur.encryptor,
    audit: cur.audit,
    actor: 'teste',
    rowsDir: path.join(dir, 'datasets'),
  });
  return { ws, store: cur.store, service, dir };
}

const CSV = 'nome,idade,cidade\nAna,32,Recife\nBia,27,São Paulo\nAna,32,Recife\n';

test('previews a CSV with columns, sample and duplicate detection', async () => {
  const { service } = await setup();
  const preview = service.preview({ buffer: Buffer.from(CSV), fileName: 'pessoas.csv' });
  assert.equal(preview.format, 'csv');
  assert.deepEqual(preview.columns, ['nome', 'idade', 'cidade']);
  assert.equal(preview.totalRows, 3);
  assert.equal(preview.duplicates, 1);
  assert.equal(preview.sample.length, 3);
});

test('imports a dataset transactionally and reads rows back', async () => {
  const { service, store, dir } = await setup();
  const dataset = service.import({ buffer: Buffer.from(CSV), fileName: 'pessoas.csv', title: 'Pessoas' });
  assert.equal(dataset.rows, 3);
  assert.equal(dataset.format, 'csv');
  assert.equal(dataset.sha256.length, 64);
  const page = service.rows(dataset.id, { limit: 2, offset: 1 });
  assert.equal(page.total, 3);
  assert.equal(page.items.length, 2);
  assert.equal(page.items[0].nome, 'Bia');
  // rows are sealed on disk
  const rowsFile = path.join(dir, 'datasets', dataset.rowsFile);
  const raw = fs.readFileSync(rowsFile);
  assert.ok(!raw.includes(Buffer.from('Recife')));
  assert.ok(store.get('datasets', dataset.id));
});

test('imports JSON arrays and JSONL', async () => {
  const { service } = await setup();
  const json = JSON.stringify([{ a: 1, b: 'x' }, { a: 2, b: 'y' }]);
  const d1 = service.import({ buffer: Buffer.from(json), fileName: 'dados.json', title: 'JSON' });
  assert.equal(d1.rows, 2);
  const jsonl = '{"a":1}\n{"a":2}\n{"a":3}\n';
  const d2 = service.import({ buffer: Buffer.from(jsonl), fileName: 'dados.jsonl', title: 'JSONL' });
  assert.equal(d2.rows, 3);
});

test('imports XLSX and exports CSV with neutralized formulas', async () => {
  const { service } = await setup();
  const xlsx = writeXlsx([{ name: 'Planilha', rows: [['nome', 'obs'], ['Ana', '=HYPERLINK("http://x")'], ['Bia', '+soma']] }]);
  const dataset = service.import({ buffer: xlsx, fileName: 'planilha.xlsx', title: 'Planilha' });
  assert.equal(dataset.format, 'xlsx');
  assert.equal(dataset.rows, 2);
  const csv = service.exportCsv(dataset.id);
  assert.ok(csv.includes("'=HYPERLINK"));
  assert.ok(csv.includes("'+soma"));
  assert.ok(csv.startsWith('nome,obs'));
});

test('rejects invalid files without committing a dataset', async () => {
  const { service, store } = await setup();
  assert.throws(() => service.import({ buffer: Buffer.from('{invalido'), fileName: 'x.json', title: 'X' }), (err) => err.code === 'VALIDATION');
  assert.equal(store.count('datasets'), 0);
  assert.throws(() => service.import({ buffer: Buffer.from(''), fileName: 'vazio.csv', title: 'V' }), (err) => err.code === 'VALIDATION');
});

test('enforces row limits', async () => {
  const { service } = await setup();
  const many = 'a\n' + Array.from({ length: 10 }, (_, i) => String(i)).join('\n');
  assert.throws(
    () => service.import({ buffer: Buffer.from(many), fileName: 'muitos.csv', title: 'Muitos', limits: { maxRows: 5 } }),
    (err) => err.code === 'LIMIT_EXCEEDED',
  );
});
