import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { zipSync, unzipSync } from 'fflate';
import { AppError } from '../core/errors.mjs';
import { ensureDir, writeFileAtomic, safeJoin } from '../core/fs-util.mjs';
import { sha256Hex, hashObject } from '../store/hash-chain.mjs';
import { deriveKey, createEncryptor, DEFAULT_KDF, randomSalt } from '../security/crypto.mjs';

const FORMAT = 'osintdawn-backup';
const VERSION = 1;
const CHECK_PLAINTEXT = 'osintdawn-backup:v1';
const SKIP_DIRS = new Set(['backups', 'exports', 'quarantine']);
const SKIP_FILES = new Set(['store.lock']);
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024 * 1024;

/**
 * Encrypted workspace backups.
 *
 * The package is a zip of the (already encrypted) workspace files, itself
 * sealed with a key derived from a *separate* backup password. Each file is
 * listed with its SHA-256 in a manifest, verified on creation and on every
 * restore. The workspace password remains required to open the restored
 * workspace; the backup password only protects the package.
 */
export class BackupService {
  constructor({ workspaceService, kdf = DEFAULT_KDF, appVersion = '0.0.0', maxBytes = DEFAULT_MAX_BYTES }) {
    this.ws = workspaceService;
    this.kdf = kdf;
    this.appVersion = appVersion;
    this.maxBytes = maxBytes;
  }

  _pickWorkspace(workspaceId) {
    if (workspaceId) {
      const entry = this.ws.get(workspaceId);
      if (!entry) throw new AppError('NOT_FOUND', 'Workspace não encontrado.', { status: 404 });
      return entry;
    }
    const active = this.ws.current();
    if (active) return this.ws.get(active.id);
    const all = this.ws.list();
    if (all.length === 1) return all[0];
    throw new AppError('VALIDATION', 'Informe o workspace a ser copiado.');
  }

  _assertNotBeingWritten(dir) {
    const lockPath = path.join(dir, 'store.lock');
    if (!fs.existsSync(lockPath)) return;
    try {
      const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
      if (lock.pid && lock.pid !== process.pid) {
        throw new AppError('LOCKED', 'O workspace está aberto em outra instância; bloqueie-o antes do backup.', { status: 423 });
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  _collectFiles(dir) {
    const files = [];
    let total = 0;
    const walk = (current, rel) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        const relPath = rel ? `${rel}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          walk(full, relPath);
          continue;
        }
        if (!entry.isFile() || SKIP_FILES.has(entry.name) || entry.name.includes('.tmp-')) continue;
        const size = fs.statSync(full).size;
        total += size;
        if (total > this.maxBytes) throw new AppError('LIMIT_EXCEEDED', 'Workspace maior que o limite de backup.', { status: 413 });
        files.push([relPath, fs.readFileSync(full)]);
      }
    };
    walk(dir, '');
    return files;
  }

  async createBackup({ password, workspaceId = null, kind = 'manual', destination = null }) {
    if (!password || String(password).length < 8) throw new AppError('VALIDATION', 'A senha do backup deve ter ao menos 8 caracteres.');
    const entry = this._pickWorkspace(workspaceId);
    const active = this.ws.current();
    if (active?.id === entry.id) active.store.snapshot();
    const dir = this.ws.directoryOf(entry.id);
    this._assertNotBeingWritten(dir);
    const files = this._collectFiles(dir);
    const manifest = {
      format: FORMAT,
      version: VERSION,
      workspaceId: entry.id,
      workspaceName: entry.name,
      createdAt: new Date().toISOString(),
      appVersion: this.appVersion,
      files: files.map(([rel, buf]) => ({ path: rel, sha256: sha256Hex(buf), size: buf.length })),
    };
    const manifestHash = hashObject(manifest);
    const zip = zipSync(Object.fromEntries(files.map(([rel, buf]) => [rel, new Uint8Array(buf)])), { level: 6 });
    const salt = Buffer.from(randomSalt()).toString('base64');
    const kdf = { algorithm: this.kdf.algorithm, t: this.kdf.t, m: this.kdf.m, p: this.kdf.p, dkLen: this.kdf.dkLen, salt };
    const key = deriveKey(password, salt, kdf);
    let check;
    let payload;
    try {
      const enc = createEncryptor(key);
      check = enc.encrypt(Buffer.from(CHECK_PLAINTEXT)).toString('base64');
      payload = enc.encrypt(Buffer.from(zip)).toString('base64');
    } finally {
      key.fill(0);
    }
    const pkg = { format: FORMAT, version: VERSION, kdf, manifest, manifestHash, check, payload };
    const buffer = Buffer.from(JSON.stringify(pkg));
    const target = destination
      ? path.resolve(destination)
      : path.join(dir, 'backups', `${entry.id}-${manifest.createdAt.replace(/[:.]/g, '-')}.dawnbackup`);
    ensureDir(path.dirname(target));
    writeFileAtomic(target, buffer);
    const record = { path: target, sha256: sha256Hex(buffer), manifestHash, files: manifest.files.length, size: buffer.length, workspaceId: entry.id };

    if (active) {
      active.store.transaction((tx) => {
        const backupRecord = tx.insert('backup_records', {
          path: target,
          createdAt: manifest.createdAt,
          size: buffer.length,
          sha256: record.sha256,
          verified: true,
          workspaceId: entry.id,
          kind,
        });
        active.audit.append({ action: 'backup.created', objectCollection: 'backup_records', objectId: backupRecord.id }, { tx });
      });
    }
    return record;
  }

  _openPackage({ path: file, password }) {
    if (!fs.existsSync(file)) throw new AppError('NOT_FOUND', 'Backup não encontrado.', { status: 404 });
    let pkg;
    try {
      pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new AppError('VALIDATION', 'Arquivo não é um backup válido.');
    }
    if (pkg.format !== FORMAT || pkg.version > VERSION) throw new AppError('VALIDATION', 'Formato de backup desconhecido.');
    let key;
    try {
      key = deriveKey(password, pkg.kdf.salt, pkg.kdf);
    } catch {
      throw new AppError('VALIDATION', 'Parâmetros de KDF inválidos no backup.');
    }
    try {
      const enc = createEncryptor(key);
      try {
        const check = enc.decrypt(Buffer.from(pkg.check, 'base64')).toString('utf8');
        if (check !== CHECK_PLAINTEXT) throw new Error('check mismatch');
      } catch {
        throw new AppError('UNAUTHORIZED', 'Senha do backup incorreta.', { status: 401 });
      }
      let zip;
      try {
        zip = enc.decrypt(Buffer.from(pkg.payload, 'base64'));
      } catch {
        throw new AppError('INTEGRITY', 'Pacote de backup adulterado ou corrompido.');
      }
      if (hashObject(pkg.manifest) !== pkg.manifestHash) throw new AppError('INTEGRITY', 'Manifesto do backup adulterado.');
      let files;
      try {
        files = unzipSync(new Uint8Array(zip));
      } catch {
        throw new AppError('INTEGRITY', 'Conteúdo do backup inválido.');
      }
      const expected = new Set();
      for (const item of pkg.manifest.files) {
        expected.add(item.path);
        const buf = files[item.path];
        if (!buf || buf.length !== item.size || sha256Hex(buf) !== item.sha256) {
          throw new AppError('INTEGRITY', `Arquivo do backup divergente: ${item.path}`);
        }
      }
      for (const name of Object.keys(files)) {
        if (!expected.has(name)) throw new AppError('INTEGRITY', `Arquivo inesperado no backup: ${name}`);
      }
      return { pkg, files };
    } finally {
      key.fill(0);
    }
  }

  async verifyBackup({ path: file, password }) {
    const { pkg } = this._openPackage({ path: file, password });
    return {
      ok: true,
      workspaceId: pkg.manifest.workspaceId,
      workspaceName: pkg.manifest.workspaceName,
      createdAt: pkg.manifest.createdAt,
      manifestHash: pkg.manifestHash,
      files: pkg.manifest.files.map((f) => f.path),
    };
  }

  async restoreBackup({ path: file, password, name = null, forceId = null }) {
    const { pkg, files } = this._openPackage({ path: file, password });
    const newId = forceId ?? randomUUID();
    const targetDir = this.ws.workspaceDir(newId);
    if (fs.existsSync(targetDir)) throw new AppError('CONFLICT', 'Já existe um workspace com este identificador.', { status: 409 });
    const staging = path.join(this.ws.dataDir, 'workspaces', `.restore-${newId}-${Date.now()}`);
    ensureDir(staging);
    try {
      for (const item of pkg.manifest.files) {
        const dest = safeJoin(staging, item.path);
        ensureDir(path.dirname(dest));
        fs.writeFileSync(dest, files[item.path], { mode: 0o600 });
      }
      const metaPath = path.join(staging, 'workspace.json');
      if (!fs.existsSync(metaPath)) throw new AppError('INTEGRITY', 'Backup sem metadados do workspace.');
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      meta.id = newId;
      meta.name = name ?? `${meta.name} (restaurado)`;
      meta.archived = false;
      meta.updatedAt = new Date().toISOString();
      writeFileAtomic(metaPath, JSON.stringify(meta, null, 2));
      fs.renameSync(staging, targetDir);
      for (const sub of ['objects', 'backups', 'exports', 'datasets']) ensureDir(path.join(targetDir, sub));
      const workspace = this.ws.adopt({ id: newId, meta });
      return { workspace, directory: targetDir, restoredAt: meta.updatedAt };
    } catch (err) {
      try {
        fs.rmSync(staging, { recursive: true, force: true });
      } catch {
        /* staging is ours; leaving it is safer than deleting anything else */
      }
      throw err;
    }
  }
}
