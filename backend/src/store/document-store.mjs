import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { AppError } from '../core/errors.mjs';
import { validateDocument } from '../core/validate.mjs';
import { canonicalJson, hashObject, GENESIS_HASH } from './hash-chain.mjs';

const FORMAT = 'osintdawn-store';
const FORMAT_VERSION = 1;
const SNAPSHOT_INTERVAL = 500;
const WAL_FILE = 'store.wal';
const SNAPSHOT_FILE = 'store.snapshot.json';
const META_FILE = 'store.meta.json';
const LOCK_FILE = 'store.lock';

const clone = (value) => structuredClone(value);

function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code !== 'ESRCH';
  }
}

/**
 * Embedded, append-only document store.
 *
 * Durability model: every committed transaction is appended as one line to a
 * write-ahead log and fsynced before it becomes visible to callers. Each line
 * carries a SHA-256 hash chained to the previous one, so any modification of
 * history is detectable on the next open. Periodic snapshots keep the log
 * replay short. The log can be encrypted with an injected encryptor
 * (see security/crypto.mjs), in which case every line is sealed before it
 * touches disk.
 */
export class DocumentStore {
  static async open({ dir, schemas, encryptor = null }) {
    const store = new DocumentStore({ dir, schemas, encryptor });
    store._open();
    return store;
  }

  constructor({ dir, schemas, encryptor }) {
    this.dir = path.resolve(dir);
    this.schemas = schemas ?? {};
    this.encryptor = encryptor;
    this.docs = new Map();
    this.indexes = new Map();
    this.seq = 0;
    this.lastHash = GENESIS_HASH;
    this.snapshotSeq = 0;
    this.walFd = null;
    this.lockPath = null;
    this.recoveredTail = false;
    this._pending = null;
    this._undo = null;
    for (const name of Object.keys(this.schemas)) this.docs.set(name, new Map());
  }

  // ------------------------------------------------------------------ open

  _open() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this._acquireLock();
    try {
      this._loadMeta();
      this._loadSnapshot();
      this._loadWal();
      this._buildIndexes();
      this.walFd = fs.openSync(path.join(this.dir, WAL_FILE), 'a');
    } catch (err) {
      this._releaseLock();
      throw err;
    }
  }

  _acquireLock() {
    const lockPath = path.join(this.dir, LOCK_FILE);
    const payload = JSON.stringify({ pid: process.pid, host: os.hostname(), at: new Date().toISOString() });
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeSync(fd, payload);
      fs.closeSync(fd);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      let existing = null;
      try {
        existing = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      } catch {
        existing = null;
      }
      if (existing?.pid && pidAlive(existing.pid)) {
        throw new AppError('LOCKED', 'Este workspace já está aberto em outra instância do OSINTDawn.', {
          status: 423,
          details: { pid: existing.pid, host: existing.host },
        });
      }
      fs.writeFileSync(lockPath, payload, { mode: 0o600 });
    }
    this.lockPath = lockPath;
  }

  _releaseLock() {
    if (!this.lockPath) return;
    try {
      fs.unlinkSync(this.lockPath);
    } catch {
      /* already gone */
    }
    this.lockPath = null;
  }

  _loadMeta() {
    const metaPath = path.join(this.dir, META_FILE);
    const encryption = this.encryptor?.describe?.() ?? null;
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      if (meta.format !== FORMAT || meta.version > FORMAT_VERSION) {
        throw new AppError('INTEGRITY', 'Formato de store desconhecido ou mais novo que este aplicativo.');
      }
      if (meta.encryption && !this.encryptor) {
        throw new AppError('NEEDS_KEY', 'Este workspace é criptografado. Informe a senha para abri-lo.', { status: 401 });
      }
      if (!meta.encryption && this.encryptor) {
        throw new AppError('CONFIG', 'Chave fornecida para um workspace sem criptografia.');
      }
      this.meta = meta;
    } else {
      this.meta = {
        format: FORMAT,
        version: FORMAT_VERSION,
        storeId: randomUUID(),
        createdAt: new Date().toISOString(),
        encryption,
      };
      this._writeFileAtomic(META_FILE, Buffer.from(JSON.stringify(this.meta, null, 2)));
    }
  }

  _loadSnapshot() {
    const snapshotPath = path.join(this.dir, SNAPSHOT_FILE);
    if (!fs.existsSync(snapshotPath)) return;
    const envelope = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
    let text;
    if (envelope.e) {
      if (!this.encryptor) throw new AppError('NEEDS_KEY', 'Snapshot criptografado sem chave.');
      text = this.encryptor.decrypt(Buffer.from(envelope.ct, 'base64')).toString('utf8');
    } else {
      text = envelope.payload;
    }
    let snapshot;
    try {
      snapshot = JSON.parse(text);
    } catch {
      throw new AppError('INTEGRITY', 'Snapshot corrompido.');
    }
    if (snapshot.checksum !== hashObject({ seq: snapshot.seq, lastHash: snapshot.lastHash, docs: snapshot.docs })) {
      throw new AppError('INTEGRITY', 'Snapshot adulterado ou corrompido (checksum divergente).');
    }
    this.seq = snapshot.seq;
    this.lastHash = snapshot.lastHash;
    this.snapshotSeq = snapshot.seq;
    for (const [col, docs] of Object.entries(snapshot.docs ?? {})) {
      if (!this.docs.has(col)) continue;
      for (const [id, doc] of Object.entries(docs)) this.docs.get(col).set(id, doc);
    }
  }

  _decodeWalLine(line) {
    const text = line.toString('utf8');
    if (!this.encryptor) return JSON.parse(text);
    const envelope = JSON.parse(text);
    if (!envelope.e) {
      // A plaintext line in an encrypted store is a downgrade attempt.
      throw new Error('plaintext line in encrypted store');
    }
    const plain = this.encryptor.decrypt(Buffer.from(envelope.ct, 'base64'));
    return JSON.parse(plain.toString('utf8'));
  }

  _loadWal() {
    const walPath = path.join(this.dir, WAL_FILE);
    if (!fs.existsSync(walPath)) return;
    const buf = fs.readFileSync(walPath);
    let offset = 0;
    let prev = GENESIS_HASH;
    let expectedSeq = 1;
    while (offset < buf.length) {
      const nl = buf.indexOf(0x0a, offset);
      const end = nl === -1 ? buf.length : nl;
      const line = buf.subarray(offset, end);
      if (line.length === 0) {
        offset = end + 1;
        continue;
      }
      let tx;
      try {
        tx = this._decodeWalLine(line);
      } catch (err) {
        if (nl === -1) {
          // Torn final write from a crash: discard the partial tail.
          this.recoveredTail = true;
          break;
        }
        throw new AppError('INTEGRITY', 'Registro do WAL ilegível no meio do arquivo: possível adulteração.', {
          cause: err,
        });
      }
      if (tx.seq !== expectedSeq || tx.prev !== prev) {
        throw new AppError('INTEGRITY', `Cadeia de hashes quebrada na transação ${tx.seq}.`);
      }
      const expected = hashObject({ v: tx.v, seq: tx.seq, ts: tx.ts, ops: tx.ops, prev: tx.prev });
      if (expected !== tx.hash) {
        throw new AppError('INTEGRITY', `Hash inválido na transação ${tx.seq}: o histórico foi adulterado.`);
      }
      if (tx.seq > this.snapshotSeq) {
        this._applyOps(tx.ops);
        this.seq = tx.seq;
        this.lastHash = tx.hash;
      }
      prev = tx.hash;
      expectedSeq = tx.seq + 1;
      offset = end + 1;
    }
    if (offset < buf.length) {
      // Keep only complete, verified transactions.
      fs.truncateSync(walPath, offset);
      this.recoveredTail = true;
    }
  }

  _buildIndexes() {
    for (const [col, schema] of Object.entries(this.schemas)) {
      const perCollection = new Map();
      for (const index of schema.indexes ?? []) {
        const key = index.fields.join(',');
        perCollection.set(key, { fields: index.fields, unique: !!index.unique, values: new Map() });
      }
      this.indexes.set(col, perCollection);
    }
    for (const [col, docs] of this.docs) {
      for (const doc of docs.values()) this._indexDoc(col, doc);
    }
  }

  // -------------------------------------------------------------- helpers

  _schema(collection) {
    const schema = this.schemas[collection];
    if (!schema) {
      throw new AppError('UNKNOWN_COLLECTION', `Coleção desconhecida: ${collection}`, { status: 500 });
    }
    return schema;
  }

  _indexKey(doc, fields) {
    return JSON.stringify(fields.map((f) => doc[f] ?? null));
  }

  _indexDoc(collection, doc, { remove = false } = {}) {
    const idxs = this.indexes.get(collection);
    if (!idxs) return;
    for (const idx of idxs.values()) {
      const valueKey = this._indexKey(doc, idx.fields);
      let set = idx.values.get(valueKey);
      if (remove) {
        if (set) {
          set.delete(doc.id);
          if (set.size === 0) idx.values.delete(valueKey);
        }
        continue;
      }
      if (!set) {
        set = new Set();
        idx.values.set(valueKey, set);
      }
      if (idx.unique && set.size > 0 && !set.has(doc.id)) {
        throw new AppError('UNIQUE_VIOLATION', `Já existe um registro com ${idx.fields.join(', ')} igual.`, {
          status: 409,
          details: { collection, fields: idx.fields },
        });
      }
      set.add(doc.id);
    }
  }

  _checkUnique(collection, doc, excludeId = null) {
    for (const idx of this.indexes.get(collection)?.values() ?? []) {
      if (!idx.unique) continue;
      const set = idx.values.get(this._indexKey(doc, idx.fields));
      if (set && [...set].some((id) => id !== excludeId && id !== doc.id)) {
        throw new AppError('UNIQUE_VIOLATION', `Já existe um registro com ${idx.fields.join(', ')} igual.`, {
          status: 409,
          details: { collection, fields: idx.fields },
        });
      }
    }
  }

  _checkRefs(collection, doc) {
    const schema = this._schema(collection);
    for (const ref of schema.refs ?? []) {
      const value = doc[ref.field];
      if (value == null) continue;
      const values = Array.isArray(value) ? value : [value];
      const target = this.docs.get(ref.collection);
      if (!target) throw new AppError('INTERNAL', `Referência para coleção inexistente: ${ref.collection}`);
      for (const v of values) {
        if (!target.has(v)) {
          throw new AppError('REF_NOT_FOUND', `Referência inexistente: ${ref.collection}/${v}.`, {
            status: 409,
            details: { field: ref.field, collection: ref.collection, id: v },
          });
        }
      }
    }
  }

  _checkInUse(collection, id) {
    for (const [col, schema] of Object.entries(this.schemas)) {
      for (const ref of schema.refs ?? []) {
        if (ref.collection !== collection) continue;
        for (const doc of this.docs.get(col).values()) {
          const value = doc[ref.field];
          const hit = Array.isArray(value) ? value.includes(id) : value === id;
          if (hit) {
            throw new AppError('REF_IN_USE', `Registro referenciado por ${col}/${doc.id}.`, {
              status: 409,
              details: { collection: col, id: doc.id, field: ref.field },
            });
          }
        }
      }
    }
  }

  _applyPut(collection, doc) {
    const docs = this.docs.get(collection);
    const existing = docs.get(doc.id);
    if (existing) this._indexDoc(collection, existing, { remove: true });
    docs.set(doc.id, doc);
    this._indexDoc(collection, doc);
  }

  _applyDel(collection, id) {
    const docs = this.docs.get(collection);
    const existing = docs.get(id);
    if (!existing) return;
    this._indexDoc(collection, existing, { remove: true });
    docs.delete(id);
  }

  _applyOps(ops) {
    for (const op of ops) {
      if (op.op === 'put') this._applyPut(op.col, op.doc);
      else if (op.op === 'del') this._applyDel(op.col, op.id);
      else throw new AppError('INTEGRITY', `Operação desconhecida no WAL: ${op.op}`);
    }
  }

  _encodeWalLine(tx) {
    const text = JSON.stringify(tx);
    if (!this.encryptor) return Buffer.from(text + '\n');
    const sealed = this.encryptor.encrypt(Buffer.from(text));
    return Buffer.from(JSON.stringify({ v: 1, e: 1, ct: sealed.toString('base64') }) + '\n');
  }

  _commit(ops) {
    if (ops.length === 0) return;
    const seq = this.seq + 1;
    const ts = new Date().toISOString();
    const base = { v: 1, seq, ts, ops, prev: this.lastHash };
    const tx = { ...base, hash: hashObject(base) };
    const line = this._encodeWalLine(tx);
    try {
      fs.writeSync(this.walFd, line);
      fs.fsyncSync(this.walFd);
    } catch (err) {
      throw new AppError('INTERNAL', 'Falha ao gravar no WAL; a transação foi descartada.', { cause: err });
    }
    this._applyOps(ops);
    this.seq = seq;
    this.lastHash = tx.hash;
    if (this.seq - this.snapshotSeq >= SNAPSHOT_INTERVAL) this.snapshot();
  }

  // --------------------------------------------------------------- public

  insert(collection, doc) {
    const schema = this._schema(collection);
    const normalized = validateDocument(collection, schema, doc);
    const id = normalized.id ?? randomUUID();
    normalized.id = id;
    const docs = this.docs.get(collection);
    if (docs.has(id)) throw new AppError('CONFLICT', `Já existe ${collection}/${id}.`, { status: 409 });
    const now = new Date().toISOString();
    const full = { ...normalized, version: 1, createdAt: now, updatedAt: now };
    this._checkRefs(collection, full);
    this._checkUnique(collection, full);
    const op = { op: 'put', col: collection, id, doc: clone(full) };
    return this._run([op], () => clone(full));
  }

  update(collection, id, patch, { expectedVersion } = {}) {
    this._schema(collection);
    const existing = this.get(collection, id);
    if (!existing) throw new AppError('NOT_FOUND', `${collection}/${id} não encontrado.`, { status: 404 });
    if (expectedVersion != null && existing.version !== expectedVersion) {
      throw new AppError('CONFLICT', `Versão divergente (esperada ${expectedVersion}, atual ${existing.version}).`, {
        status: 409,
        details: { current: existing.version },
      });
    }
    if (patch.id && patch.id !== id) throw new AppError('VALIDATION', 'Não é permitido alterar o id.');
    const merged = validateDocument(collection, this.schemas[collection], {
      ...existing,
      ...patch,
      id,
      version: existing.version + 1,
      createdAt: existing.createdAt,
      updatedAt: new Date().toISOString(),
    });
    this._checkRefs(collection, merged);
    this._checkUnique(collection, merged, id);
    const op = { op: 'put', col: collection, id, doc: clone(merged) };
    return this._run([op], () => clone(merged));
  }

  remove(collection, id) {
    this._schema(collection);
    if (!this.get(collection, id)) {
      throw new AppError('NOT_FOUND', `${collection}/${id} não encontrado.`, { status: 404 });
    }
    this._checkInUse(collection, id);
    return this._run([{ op: 'del', col: collection, id }], () => true);
  }

  get(collection, id) {
    const doc = this.docs.get(collection)?.get(id);
    return doc ? clone(doc) : undefined;
  }

  has(collection, id) {
    return this.docs.get(collection)?.has(id) ?? false;
  }

  list(collection, { filter = null, sort = null, limit = 200, offset = 0 } = {}) {
    this._schema(collection);
    let items = [...this.docs.get(collection).values()];
    if (filter) items = items.filter((doc) => matchesFilter(doc, filter));
    if (sort) items.sort(comparator(sort));
    else items.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    const total = items.length;
    const max = Math.min(Math.max(Number(limit) || 0, 0), 1000);
    return { items: items.slice(offset, offset + max).map(clone), total, limit: max, offset };
  }

  count(collection, filter = null) {
    return this.list(collection, { filter, limit: 1000 }).total;
  }

  transaction(fn) {
    if (this._pending) throw new AppError('INTERNAL', 'Transações aninhadas não são suportadas.');
    const pending = [];
    const undo = [];
    this._pending = pending;
    this._undo = undo;
    try {
      const result = fn(this._txApi());
      this._pending = null;
      this._undo = null;
      this._commit(pending);
      return result;
    } catch (err) {
      for (const u of undo.reverse()) u();
      throw err;
    } finally {
      this._pending = null;
      this._undo = null;
    }
  }

  _txApi() {
    return {
      insert: (col, doc) => this.insert(col, doc),
      update: (col, id, patch, opts) => this.update(col, id, patch, opts),
      remove: (col, id) => this.remove(col, id),
      get: (col, id) => this.get(col, id),
      list: (col, opts) => this.list(col, opts),
    };
  }

  _stageApply(op) {
    const docs = this.docs.get(op.col);
    const before = docs.get(op.id) ?? null;
    if (op.op === 'put') {
      this._applyPut(op.col, op.doc);
      this._undo.push(() => (before ? this._applyPut(op.col, before) : this._applyDel(op.col, op.id)));
    } else {
      this._applyDel(op.col, op.id);
      if (before) this._undo.push(() => this._applyPut(op.col, before));
    }
  }

  _run(ops, resultFn) {
    if (this._pending) {
      for (const op of ops) this._stageApply(op);
      this._pending.push(...ops);
      return resultFn();
    }
    this._commit(ops);
    return resultFn();
  }

  snapshot() {
    if (this._pending) throw new AppError('INTERNAL', 'Snapshot durante transação não é seguro.');
    const docs = {};
    for (const [col, map] of this.docs) docs[col] = Object.fromEntries(map);
    const payload = { seq: this.seq, lastHash: this.lastHash, docs };
    payload.checksum = hashObject(payload);
    const text = JSON.stringify(payload);
    const envelope = this.encryptor
      ? { v: 1, e: 1, ct: this.encryptor.encrypt(Buffer.from(text)).toString('base64') }
      : { v: 1, e: 0, payload: text };
    this._writeFileAtomic(SNAPSHOT_FILE, Buffer.from(JSON.stringify(envelope)));
    this.snapshotSeq = this.seq;
  }

  _writeFileAtomic(name, buffer) {
    const target = path.join(this.dir, name);
    const tmp = `${target}.tmp-${process.pid}`;
    const fd = fs.openSync(tmp, 'w', 0o600);
    try {
      fs.writeSync(fd, buffer);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, target);
    try {
      const dirFd = fs.openSync(this.dir, 'r');
      fs.fsyncSync(dirFd);
      fs.closeSync(dirFd);
    } catch {
      /* directory fsync is not supported everywhere */
    }
  }

  verifyIntegrity() {
    return { ok: true, seq: this.seq, lastHash: this.lastHash, recoveredTail: this.recoveredTail };
  }

  close({ snapshot = true } = {}) {
    try {
      if (this.walFd != null && snapshot && !this._pending) this.snapshot();
    } finally {
      if (this.walFd != null) {
        fs.closeSync(this.walFd);
        this.walFd = null;
      }
      this._releaseLock();
    }
  }
}

function matchesFilter(doc, filter) {
  for (const [field, cond] of Object.entries(filter)) {
    const value = doc[field];
    if (cond !== null && typeof cond === 'object' && !Array.isArray(cond)) {
      if ('$in' in cond && !cond.$in.includes(value)) return false;
      if ('$prefix' in cond && !(typeof value === 'string' && value.startsWith(cond.$prefix))) return false;
      if ('$contains' in cond) {
        if (typeof value === 'string' && !value.includes(cond.$contains)) return false;
        if (Array.isArray(value) && !value.includes(cond.$contains)) return false;
      }
      if ('$exists' in cond && (value !== undefined) !== cond.$exists) return false;
      if ('$ne' in cond && value === cond.$ne) return false;
    } else if (value !== cond) {
      return false;
    }
  }
  return true;
}

function comparator({ field, dir = 'asc' }) {
  const sign = dir === 'desc' ? -1 : 1;
  return (a, b) => {
    const av = a[field];
    const bv = b[field];
    if (av === bv) return 0;
    if (av === undefined || av === null) return 1;
    if (bv === undefined || bv === null) return -1;
    return (av < bv ? -1 : 1) * sign;
  };
}
