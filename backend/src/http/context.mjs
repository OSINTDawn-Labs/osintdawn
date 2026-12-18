import path from 'node:path';
import { AppError } from '../core/errors.mjs';
import { WorkspaceService } from '../domains/workspace-service.mjs';
import { createDomainServices } from '../domains/crud-services.mjs';
import { EvidenceService } from '../domains/evidence-service.mjs';
import { DatasetService } from '../domains/dataset-service.mjs';
import { ObjectVault } from '../storage/object-vault.mjs';
import { SearchService } from '../search/search-service.mjs';
import { ReportsService } from '../reports/reports-service.mjs';
import { BackupService } from '../backup/backup-service.mjs';
import { GovernanceService } from '../governance/governance-service.mjs';
import { DiagnosticsService } from '../diagnostics/diagnostics-service.mjs';
import { DEFAULT_KDF } from '../security/crypto.mjs';

/**
 * Process-wide application context. One workspace may be open at a time;
 * `runtime` holds the composed services for that workspace and is dropped on
 * lock so keys and stores do not outlive the session.
 */
export class AppContext {
  constructor({ dataDir, appVersion, kdf = DEFAULT_KDF, actor = 'Operador local' }) {
    this.dataDir = dataDir;
    this.appVersion = appVersion;
    this.kdf = kdf;
    this.actor = actor;
    this.workspaces = new WorkspaceService({ dataDir, appVersion, kdf, actor });
    this.runtime = null;
  }

  currentWorkspace() {
    return this.workspaces.current();
  }

  requireRuntime() {
    this._refresh();
    if (!this.runtime) throw new AppError('LOCKED', 'Nenhum workspace aberto.', { status: 423 });
    return this.runtime;
  }

  _refresh() {
    const current = this.workspaces.current();
    if (!current) {
      this.runtime = null;
      return;
    }
    if (this.runtime && this.runtime.workspaceId === current.id) return;
    const dir = this.workspaces.directoryOf(current.id);
    const { store, audit, encryptor } = current;
    const services = createDomainServices({ store, audit });
    const vault = new ObjectVault({ dir: path.join(dir, 'objects'), encryptor });
    const evidence = new EvidenceService({
      store,
      vault,
      audit,
      actor: this.actor,
      appVersion: this.appVersion,
      exportsDir: path.join(dir, 'exports'),
    });
    const datasets = new DatasetService({ store, encryptor, audit, actor: this.actor, rowsDir: path.join(dir, 'datasets') });
    const search = new SearchService({ store });
    search.rebuild();
    this.runtime = {
      workspaceId: current.id,
      workspace: current,
      dir,
      store,
      audit,
      encryptor,
      services,
      vault,
      evidence,
      datasets,
      search,
      searchSeq: store.seq,
      reports: new ReportsService({ store, audit, appVersion: this.appVersion }),
      backups: new BackupService({ workspaceService: this.workspaces, kdf: this.kdf, appVersion: this.appVersion }),
      governance: new GovernanceService({ store, audit, actor: this.actor }),
      diagnostics: new DiagnosticsService({ store, audit, vault, appVersion: this.appVersion }),
    };
  }

  /** Search index is rebuilt lazily whenever the store changed since last time. */
  freshSearch() {
    const rt = this.requireRuntime();
    if (rt.searchSeq !== rt.store.seq) {
      rt.search.rebuild();
      rt.searchSeq = rt.store.seq;
    }
    return rt.search;
  }

  dashboard() {
    const rt = this.requireRuntime();
    const counts = {};
    for (const collection of ['cases', 'sources', 'evidence', 'entities', 'relationships', 'claims', 'hypotheses', 'events', 'notes', 'tasks', 'reports', 'datasets', 'mindmaps', 'whiteboards']) {
      counts[collection] = rt.store.count(collection);
    }
    const casesByStatus = {};
    for (const kase of rt.store.list('cases', { limit: 1000 }).items) {
      casesByStatus[kase.status] = (casesByStatus[kase.status] ?? 0) + 1;
    }
    const tasksOpen = rt.store.list('tasks', { filter: { status: { $in: ['todo', 'doing', 'blocked'] } }, limit: 1000 }).total;
    const pendingReviews = rt.store.list('cases', { filter: { reviewAt: { $exists: true } }, limit: 1000 }).items.filter((c) => c.reviewAt && c.reviewAt <= new Date().toISOString()).length;
    return {
      counts,
      casesByStatus,
      tasksOpen,
      pendingReviews,
      recentAudit: rt.store.list('audit_events', { sort: { field: 'at', dir: 'desc' }, limit: 8 }).items.map((e) => ({
        id: e.id,
        action: e.action,
        at: e.at,
        actor: e.actor,
        result: e.result,
      })),
      integrity: { audit: rt.audit.verify().ok, store: rt.store.verifyIntegrity().ok },
      storage: rt.vault.usage(),
      backups: rt.store.count('backup_records'),
      encryption: { atRest: Boolean(rt.store.encryptor), algorithm: 'xchacha20-poly1305' },
      workspace: { id: rt.workspace.id, name: rt.workspace.name },
    };
  }

  lock() {
    const locked = this.workspaces.lock();
    this.runtime = null;
    return locked;
  }
}
