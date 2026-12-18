import fs from 'node:fs';
import { verifyCustodyEvents } from '../domains/custody-chain.mjs';

/**
 * Local diagnostics: schema counts, audit chain, custody chains, vault state,
 * encryption posture and disk space. It deliberately returns no titles, note
 * content or personal data, so its output can be shared for support.
 */
export class DiagnosticsService {
  constructor({ store, audit, vault = null, appVersion = '0.0.0' }) {
    this.store = store;
    this.audit = audit;
    this.vault = vault;
    this.appVersion = appVersion;
  }

  run() {
    const collections = {};
    for (const name of Object.keys(this.store.schemas)) collections[name] = this.store.count(name);

    const audit = this.audit.verify();
    const evidence = this.store.list('evidence', { limit: 1000 }).items;
    const custodyFailures = [];
    for (const ev of evidence) {
      const events = this.store.list('custody_events', {
        filter: { evidenceId: ev.id },
        sort: { field: 'seq', dir: 'asc' },
        limit: 1000,
      }).items;
      const result = verifyCustodyEvents(events);
      if (!result.ok) custodyFailures.push({ evidenceId: ev.id, error: result.error });
    }
    const missingObjects = this.vault ? evidence.filter((ev) => !this.vault.has(ev.storedSha256)).map((ev) => ev.id) : [];
    let disk = null;
    try {
      const stat = fs.statfsSync(this.store.dir);
      disk = { freeBytes: stat.bavail * stat.bsize, totalBytes: stat.blocks * stat.bsize };
    } catch {
      disk = null;
    }
    return {
      generatedAt: new Date().toISOString(),
      appVersion: this.appVersion,
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      store: { integrity: this.store.verifyIntegrity(), collections },
      audit: { ok: audit.ok, count: audit.count, error: audit.error ?? null },
      custody: { checked: evidence.length, ok: custodyFailures.length === 0, failures: custodyFailures },
      vault: this.vault
        ? {
            ...this.vault.usage(),
            missing: missingObjects.length,
            missingEvidenceIds: missingObjects,
            quarantineLeftovers: this.vault.quarantineLeftovers().length,
          }
        : null,
      encryption: {
        atRest: Boolean(this.store.encryptor),
        algorithm: this.store.encryptor ? 'xchacha20-poly1305' : null,
        note: 'Criptografia de aplicação em repouso; não substitui criptografia de disco do sistema operacional.',
      },
      disk,
      backups: this.store.count('backup_records'),
    };
  }
}
