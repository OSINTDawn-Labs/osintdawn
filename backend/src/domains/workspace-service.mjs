import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { AppError } from '../core/errors.mjs';
import { ensureDir, writeFileAtomic, readJson } from '../core/fs-util.mjs';
import { DocumentStore } from '../store/document-store.mjs';
import { AuditService } from '../audit/audit-service.mjs';
import { schemas } from './schemas.mjs';
import { createKeyring, unlockKeyring, createEncryptor, changePassword as rewrapPassword, DEFAULT_KDF } from '../security/crypto.mjs';

const REGISTRY_FORMAT = 'osintdawn-registry';
const WORKSPACE_FORMAT = 'osintdawn-workspace';

/**
 * Owns workspace lifecycle: registry, on-disk layout, keyring, lock/unlock.
 * Exactly one workspace may be open per service instance; the store's own
 * lock file additionally protects against concurrent processes.
 */
export class WorkspaceService {
  constructor({ dataDir, appVersion = '0.0.0', kdf = DEFAULT_KDF, actor = 'Operador local' }) {
    this.dataDir = path.resolve(dataDir);
    this.appVersion = appVersion;
    this.kdf = kdf;
    this.actor = actor;
    this.active = null;
    ensureDir(this.dataDir);
    ensureDir(path.join(this.dataDir, 'workspaces'));
    this.registry = readJson(this.registryPath, null) ?? {
      format: REGISTRY_FORMAT,
      version: 1,
      workspaces: [],
    };
  }

  get registryPath() {
    return path.join(this.dataDir, 'registry.json');
  }

  workspaceDir(id) {
    if (!/^[0-9a-f-]{36}$/.test(String(id))) throw new AppError('VALIDATION', 'Identificador de workspace inválido.');
    return path.join(this.dataDir, 'workspaces', id);
  }

  _saveRegistry() {
    writeFileAtomic(this.registryPath, JSON.stringify(this.registry, null, 2));
  }

  _entry(id) {
    const entry = this.registry.workspaces.find((w) => w.id === id);
    if (!entry) throw new AppError('NOT_FOUND', 'Workspace não encontrado.', { status: 404 });
    return entry;
  }

  list() {
    return this.registry.workspaces
      .map((w) => ({
        id: w.id,
        name: w.name,
        description: w.description ?? '',
        classification: w.classification ?? 'unclassified',
        archived: !!w.archived,
        createdAt: w.createdAt,
        lastOpenedAt: w.lastOpenedAt ?? null,
        open: this.active?.id === w.id,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  }

  get(id) {
    return this.list().find((w) => w.id === id) ?? null;
  }

  current() {
    if (!this.active) return null;
    return {
      id: this.active.id,
      name: this.active.meta.name,
      store: this.active.store,
      audit: this.active.audit,
      encryptor: this.active.encryptor,
      meta: this.active.meta,
      integrityWarning: this.active.integrityWarning,
    };
  }

  _assertNoActive() {
    if (this.active) {
      throw new AppError('LOCKED', 'Já existe um workspace aberto nesta instância. Bloqueie-o antes de continuar.', { status: 423 });
    }
  }

  async create({ name, description = '', password, classification = 'unclassified', retentionDays = null, withRecoveryKey = true }) {
    this._assertNoActive();
    if (!name || !String(name).trim()) throw new AppError('VALIDATION', 'Informe um nome para o workspace.');
    if (String(name).length > 200) throw new AppError('VALIDATION', 'Nome do workspace longo demais.');
    const id = randomUUID();
    const dir = this.workspaceDir(id);
    ensureDir(dir);
    ensureDir(path.join(dir, 'objects'));
    ensureDir(path.join(dir, 'backups'));
    ensureDir(path.join(dir, 'exports'));
    const now = new Date().toISOString();
    const meta = {
      format: WORKSPACE_FORMAT,
      version: 1,
      id,
      name: String(name).trim(),
      description,
      classification,
      retentionDays,
      archived: false,
      createdAt: now,
      updatedAt: now,
      appVersionCreated: this.appVersion,
    };
    let keyring;
    let recoveryKey;
    try {
      ({ keyring, recoveryKey } = createKeyring({ password, kdf: this.kdf, withRecoveryKey }));
      writeFileAtomic(path.join(dir, 'keyring.json'), JSON.stringify(keyring, null, 2));
      const dataKey = unlockKeyring({ keyring, password });
      const encryptor = createEncryptor(dataKey);
      dataKey.fill(0);
      writeFileAtomic(path.join(dir, 'workspace.json'), JSON.stringify(meta, null, 2));
      const store = await DocumentStore.open({ dir, schemas, encryptor });
      const audit = new AuditService({ store, appVersion: this.appVersion, actor: this.actor });
      try {
        store.transaction((tx) => {
          tx.insert('local_profiles', { id: 'default', displayName: 'Operador local', role: 'analyst' });
          tx.insert('app_settings', { id: 'locale', value: 'pt-BR', updatedAt: now });
          tx.insert('app_settings', { id: 'theme', value: 'dark', updatedAt: now });
          if (retentionDays != null) {
            tx.insert('retention_policies', {
              id: 'workspace-default',
              name: 'Retenção padrão do workspace',
              scope: 'workspace',
              days: Number(retentionDays),
              action: 'review',
              enabled: true,
            });
          }
        });
        audit.append({ action: 'workspace.created', objectCollection: 'workspaces', objectId: id });
      } catch (err) {
        store.close({ snapshot: false });
        throw err;
      }
      this.active = { id, meta, store, audit, encryptor, integrityWarning: null };
    } catch (err) {
      if (!this.registry.workspaces.some((w) => w.id === id)) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          /* leave the partial directory rather than deleting anything uncertain */
        }
      }
      throw err;
    }
    this.registry.workspaces.push({
      id,
      name: meta.name,
      description,
      classification,
      archived: false,
      createdAt: now,
      lastOpenedAt: now,
    });
    this._saveRegistry();
    return { workspace: this.get(id), recoveryKey };
  }

  async open({ id, password = null, recoveryKey = null }) {
    if (this.active) {
      if (this.active.id === id) return this.get(id);
      throw new AppError('LOCKED', 'Feche o workspace atual antes de abrir outro.', { status: 423 });
    }
    const entry = this._entry(id);
    const dir = this.workspaceDir(id);
    const meta = readJson(path.join(dir, 'workspace.json'));
    if (!meta || meta.format !== WORKSPACE_FORMAT) throw new AppError('INTEGRITY', 'Metadados do workspace ausentes ou inválidos.');
    const keyring = readJson(path.join(dir, 'keyring.json'));
    if (!keyring) throw new AppError('INTEGRITY', 'Keyring ausente.');
    let dataKey;
    try {
      dataKey = unlockKeyring({ keyring, password, recoveryKey });
    } catch (err) {
      throw new AppError('UNAUTHORIZED', 'Senha ou chave de recuperação incorreta.', { status: 401, cause: err });
    }
    const encryptor = createEncryptor(dataKey);
    dataKey.fill(0);
    let store;
    try {
      store = await DocumentStore.open({ dir, schemas, encryptor });
    } catch (err) {
      throw err;
    }
    const audit = new AuditService({ store, appVersion: this.appVersion, actor: this.actor });
    const verification = audit.verify();
    this.active = {
      id,
      meta,
      store,
      audit,
      encryptor,
      integrityWarning: verification.ok ? null : verification.error,
    };
    entry.lastOpenedAt = new Date().toISOString();
    this._saveRegistry();
    return this.get(id);
  }

  lock() {
    if (!this.active) return false;
    this.active.store.close();
    this.active = null;
    return true;
  }

  rename(id, name) {
    if (!name || !String(name).trim()) throw new AppError('VALIDATION', 'Nome inválido.');
    const entry = this._entry(id);
    entry.name = String(name).trim();
    this._saveRegistry();
    const dir = this.workspaceDir(id);
    const meta = readJson(path.join(dir, 'workspace.json'));
    if (meta) {
      meta.name = entry.name;
      meta.updatedAt = new Date().toISOString();
      writeFileAtomic(path.join(dir, 'workspace.json'), JSON.stringify(meta, null, 2));
    }
    if (this.active?.id === id) this.active.meta.name = entry.name;
    return this.get(id);
  }

  archive(id, archived = true) {
    const entry = this._entry(id);
    entry.archived = !!archived;
    this._saveRegistry();
    const dir = this.workspaceDir(id);
    const meta = readJson(path.join(dir, 'workspace.json'));
    if (meta) {
      meta.archived = !!archived;
      meta.updatedAt = new Date().toISOString();
      writeFileAtomic(path.join(dir, 'workspace.json'), JSON.stringify(meta, null, 2));
    }
    return this.get(id);
  }

  async changePassword({ id, oldPassword, newPassword }) {
    const dir = this.workspaceDir(id);
    this._entry(id);
    const keyring = readJson(path.join(dir, 'keyring.json'));
    if (!keyring) throw new AppError('INTEGRITY', 'Keyring ausente.');
    let rotated;
    try {
      rotated = rewrapPassword({ keyring, oldPassword, newPassword, kdf: this.kdf });
    } catch (err) {
      throw new AppError('UNAUTHORIZED', err.message, { status: 401, cause: err });
    }
    writeFileAtomic(path.join(dir, 'keyring.json'), JSON.stringify(rotated, null, 2));
    if (this.active?.id === id) {
      this.active.audit.append({ action: 'workspace.password_rotated', objectCollection: 'workspaces', objectId: id });
    }
    return { rotated: true, recoveryInvalidated: true };
  }

  directoryOf(id) {
    this._entry(id);
    return this.workspaceDir(id);
  }

  /** Registers an already-materialized workspace directory (used by restore). */
  adopt({ id, meta }) {
    if (this.registry.workspaces.some((w) => w.id === id)) {
      throw new AppError('CONFLICT', 'Workspace já registrado.', { status: 409 });
    }
    this.registry.workspaces.push({
      id,
      name: meta.name,
      description: meta.description ?? '',
      classification: meta.classification ?? 'unclassified',
      archived: false,
      createdAt: meta.createdAt ?? new Date().toISOString(),
      lastOpenedAt: null,
    });
    this._saveRegistry();
    return this.get(id);
  }
}
