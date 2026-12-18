import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { AppError } from '../core/errors.mjs';
import { ensureDir, writeFileAtomic } from '../core/fs-util.mjs';
import { sha256Hex } from '../store/hash-chain.mjs';
import { detectDelimiter, parseDelimited, rowsToObjects, exportCsv, rowFingerprint } from '../datalab/tabular.mjs';
import { readXlsx, writeXlsx } from '../datalab/xlsx.mjs';

export const DEFAULT_DATASET_LIMITS = Object.freeze({
  maxFileSize: 100 * 1024 * 1024,
  maxRows: 200_000,
});

/**
 * Data Lab: safe tabular imports with preview, validation and an auditable
 * commit. Row data and the original file are sealed with the workspace key on
 * disk; only metadata lives in the document store.
 */
export class DatasetService {
  constructor({ store, encryptor, audit = null, actor = 'local', rowsDir, limits = {} }) {
    this.store = store;
    this.encryptor = encryptor;
    this.audit = audit;
    this.actor = actor;
    this.rowsDir = rowsDir;
    this.limits = { ...DEFAULT_DATASET_LIMITS, ...limits };
  }

  _detectFormat(fileName, buffer) {
    const ext = path.extname(String(fileName ?? '')).toLowerCase();
    if (ext === '.csv' || ext === '.tsv' || ext === '.json' || ext === '.jsonl' || ext === '.ndjson' || ext === '.xlsx') {
      return ext.replace('.ndjson', '.jsonl').slice(1);
    }
    const head = buffer.subarray(0, 4096).toString('utf8').trimStart();
    if (head.startsWith('[') || head.startsWith('{')) return head.includes('\n{') ? 'jsonl' : 'json';
    if (head.includes('\t')) return 'tsv';
    if (head.includes(',')) return 'csv';
    throw new AppError('VALIDATION', 'Formato de dados não suportado (use CSV, TSV, JSON, JSONL ou XLSX).');
  }

  _rowsFromObjects(objects) {
    if (!objects.length) return [];
    const columns = [...new Set(objects.flatMap((o) => Object.keys(o)))];
    return [columns, ...objects.map((o) => columns.map((c) => o[c] ?? ''))];
  }

  _parse(buffer, fileName, { sheetName = null } = {}) {
    const format = this._detectFormat(fileName, buffer);
    if (format === 'csv' || format === 'tsv') {
      const text = buffer.toString('utf8');
      const delimiter = format === 'tsv' ? '\t' : detectDelimiter(text);
      return { format, rows: parseDelimited(text, delimiter) };
    }
    if (format === 'json') {
      let data;
      try {
        data = JSON.parse(buffer.toString('utf8'));
      } catch {
        throw new AppError('VALIDATION', 'JSON inválido.');
      }
      if (!Array.isArray(data)) throw new AppError('VALIDATION', 'JSON deve ser uma lista de registros.');
      if (data.every((x) => Array.isArray(x))) return { format, rows: data };
      if (data.every((x) => x && typeof x === 'object')) return { format, rows: this._rowsFromObjects(data) };
      throw new AppError('VALIDATION', 'JSON deve conter objetos ou listas.');
    }
    if (format === 'jsonl') {
      const lines = buffer.toString('utf8').split(/\r?\n/).filter((l) => l.trim());
      const objects = lines.map((line, i) => {
        try {
          return JSON.parse(line);
        } catch {
          throw new AppError('VALIDATION', `JSONL inválido na linha ${i + 1}.`);
        }
      });
      if (!objects.every((o) => o && typeof o === 'object' && !Array.isArray(o))) {
        throw new AppError('VALIDATION', 'Cada linha do JSONL deve ser um objeto.');
      }
      return { format, rows: this._rowsFromObjects(objects) };
    }
    if (format === 'xlsx') {
      const sheets = readXlsx(buffer);
      const chosen = sheetName ? sheets.find((s) => s.name === sheetName) : sheets[0];
      if (!chosen) throw new AppError('VALIDATION', `Aba não encontrada: ${sheetName}`);
      return { format, rows: chosen.rows, sheets: sheets.map((s) => s.name), sheetName: chosen.name };
    }
    throw new AppError('VALIDATION', 'Formato de dados não suportado.');
  }

  _analyze(parsed, mapping) {
    const { columns, objects, issues } = rowsToObjects(parsed.rows, { mapping });
    const seen = new Set();
    let duplicates = 0;
    for (const obj of objects) {
      const fp = rowFingerprint(obj);
      if (seen.has(fp)) duplicates += 1;
      else seen.add(fp);
    }
    return { columns, objects, issues, duplicates };
  }

  preview({ buffer, fileName, mapping = null, sheetName = null }) {
    if (!buffer || buffer.length === 0) throw new AppError('VALIDATION', 'Arquivo vazio.');
    const parsed = this._parse(buffer, fileName, { sheetName });
    const { columns, objects, issues, duplicates } = this._analyze(parsed, mapping);
    return {
      format: parsed.format,
      sheets: parsed.sheets ?? null,
      sheetName: parsed.sheetName ?? null,
      columns,
      sample: objects.slice(0, 20),
      totalRows: objects.length,
      duplicates,
      issues,
    };
  }

  import({ buffer, fileName, title, caseIds = [], mapping = null, sheetName = null, limits = {} }) {
    if (!buffer || buffer.length === 0) throw new AppError('VALIDATION', 'Arquivo vazio.');
    if (!title || !String(title).trim()) throw new AppError('VALIDATION', 'Informe um título para o dataset.');
    const lim = { ...this.limits, ...limits };
    if (buffer.length > lim.maxFileSize) throw new AppError('LIMIT_EXCEEDED', 'Arquivo maior que o limite permitido.', { status: 413 });
    const parsed = this._parse(buffer, fileName, { sheetName });
    const { columns, objects, issues, duplicates } = this._analyze(parsed, mapping);
    if (objects.length === 0) throw new AppError('VALIDATION', 'Nenhuma linha de dados encontrada.');
    if (objects.length > lim.maxRows) throw new AppError('LIMIT_EXCEEDED', `Mais de ${lim.maxRows} linhas.`, { status: 413 });

    const id = randomUUID();
    const jsonl = objects.map((o) => JSON.stringify(o)).join('\n') + '\n';
    const rowsSealed = this.encryptor.encrypt(Buffer.from(jsonl));
    const sourceSealed = this.encryptor.encrypt(buffer);
    ensureDir(this.rowsDir);
    const rowsFile = `${id}.rows.jsonl.sealed`;
    const sourceFile = `${id}.source.sealed`;
    writeFileAtomic(path.join(this.rowsDir, rowsFile), rowsSealed);
    writeFileAtomic(path.join(this.rowsDir, sourceFile), sourceSealed);

    return this.store.transaction((tx) => {
      const dataset = tx.insert('datasets', {
        id,
        title: String(title).trim(),
        caseIds,
        originalName: String(fileName ?? ''),
        format: parsed.format,
        sha256: sha256Hex(buffer),
        rows: objects.length,
        columns,
        schemaVersion: 1,
        mapping: mapping ?? {},
        rowsFile,
        report: {
          duplicates,
          issues,
          rowsHash: sha256Hex(Buffer.from(jsonl)),
          sourceFile,
          sheetName: parsed.sheetName ?? null,
          importedAt: new Date().toISOString(),
        },
      });
      this.audit?.append({ action: 'datasets.imported', objectCollection: 'datasets', objectId: id }, { tx });
      return dataset;
    });
  }

  _readRows(dataset) {
    const file = path.join(this.rowsDir, dataset.rowsFile);
    if (!fs.existsSync(file)) throw new AppError('INTEGRITY', 'Arquivo de linhas do dataset ausente.');
    let plain;
    try {
      plain = this.encryptor.decrypt(fs.readFileSync(file));
    } catch {
      throw new AppError('INTEGRITY', 'Arquivo de linhas do dataset corrompido ou adulterado.');
    }
    const expected = dataset.report?.rowsHash;
    if (expected && sha256Hex(plain) !== expected) throw new AppError('INTEGRITY', 'Hash das linhas do dataset divergente.');
    return plain
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }

  get(id) {
    return this.store.get('datasets', id);
  }

  list(opts = {}) {
    return this.store.list('datasets', opts);
  }

  rows(datasetId, { limit = 100, offset = 0 } = {}) {
    const dataset = this.get(datasetId);
    if (!dataset) throw new AppError('NOT_FOUND', 'Dataset não encontrado.', { status: 404 });
    const all = this._readRows(dataset);
    return { items: all.slice(offset, offset + Math.min(limit, 1000)), total: all.length, limit, offset };
  }

  exportCsv(datasetId) {
    const dataset = this.get(datasetId);
    if (!dataset) throw new AppError('NOT_FOUND', 'Dataset não encontrado.', { status: 404 });
    return exportCsv(this._readRows(dataset), { columns: dataset.columns });
  }

  exportXlsx(datasetId) {
    const dataset = this.get(datasetId);
    if (!dataset) throw new AppError('NOT_FOUND', 'Dataset não encontrado.', { status: 404 });
    const rows = this._readRows(dataset);
    const header = dataset.columns ?? Object.keys(rows[0] ?? {});
    return writeXlsx([{ name: 'Dados', rows: [header, ...rows.map((r) => header.map((h) => r[h] ?? ''))] }]);
  }
}
