import { AppError } from '../core/errors.mjs';
import { readBody, readJson } from './body.mjs';
import { sha256Hex } from '../store/hash-chain.mjs';
import { inspectBuffer } from '../imports/inspect.mjs';
import { renderMarkdown } from '../../../shared/markdown.mjs';
import { REPORT_TEMPLATES } from '../reports/reports-service.mjs';

const SERVICE_KEYS = {
  cases: 'cases',
  sources: 'sources',
  entities: 'entities',
  relationships: 'relationships',
  claims: 'claims',
  claim_evidence: 'claimEvidence',
  hypotheses: 'hypotheses',
  hypothesis_evidence: 'hypothesisEvidence',
  events: 'events',
  tasks: 'tasks',
  mindmaps: 'mindmaps',
  whiteboards: 'whiteboards',
  tags: 'tags',
  object_tags: 'objectTags',
  saved_searches: 'savedSearches',
  retention_policies: 'retentionPolicies',
  retention_events: 'retentionEvents',
  notes: 'notes',
  reports: 'reports',
};

function headerList(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function decodeHeader(value, fallback = '') {
  if (!value) return fallback;
  try {
    return decodeURIComponent(String(value));
  } catch {
    return String(value);
  }
}

function toInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function registerRoutes(router, ctx) {
  const rt = () => ctx.requireRuntime();

  const requireCollection = (collection) => {
    const r = rt();
    if (!r.store.schemas[collection]) throw new AppError('NOT_FOUND', `Coleção desconhecida: ${collection}`, { status: 404 });
    return r;
  };

  const serviceFor = (runtime, collection) => {
    const key = SERVICE_KEYS[collection];
    return key ? runtime.services[key] : null;
  };

  const deleteVia = (service, id) => {
    if (typeof service.delete === 'function') return service.delete(id);
    if (typeof service.remove === 'function') return service.remove(id);
    throw new AppError('FORBIDDEN', 'Operação não suportada para esta coleção.', { status: 403 });
  };

  const parseFilter = (query) => {
    if (!query.filter) return undefined;
    try {
      return JSON.parse(query.filter);
    } catch {
      throw new AppError('VALIDATION', 'Filtro inválido.');
    }
  };

  // ------------------------------------------------------------ status

  router.get('/api/health', () => ({ ok: true, appVersion: ctx.appVersion }));

  router.get('/api/status', () => {
    const active = ctx.currentWorkspace();
    return {
      appVersion: ctx.appVersion,
      workspace: active
        ? { id: active.id, name: active.name, integrityWarning: active.integrityWarning ?? null }
        : null,
    };
  });

  // -------------------------------------------------------- workspaces

  router.get('/api/workspaces', () => ctx.workspaces.list());

  router.post('/api/workspaces', async ({ req }) => {
    const body = await readJson(req);
    const result = await ctx.workspaces.create(body);
    return { status: 201, body: result };
  });

  router.get('/api/workspaces/:id', ({ params }) => {
    const ws = ctx.workspaces.get(params.id);
    if (!ws) throw new AppError('NOT_FOUND', 'Workspace não encontrado.', { status: 404 });
    return ws;
  });

  router.patch('/api/workspaces/:id', async ({ req, params }) => {
    const body = await readJson(req);
    if (typeof body.name === 'string') ctx.workspaces.rename(params.id, body.name);
    if ('archived' in body) ctx.workspaces.archive(params.id, Boolean(body.archived));
    return ctx.workspaces.get(params.id);
  });

  router.post('/api/workspaces/:id/open', async ({ req, params }) => {
    const body = await readJson(req);
    await ctx.workspaces.open({ id: params.id, password: body.password ?? null, recoveryKey: body.recoveryKey ?? null });
    return ctx.workspaces.get(params.id);
  });

  router.post('/api/workspaces/:id/lock', () => {
    ctx.lock();
    return { locked: true };
  });

  router.post('/api/workspaces/:id/change-password', async ({ req, params }) => {
    const body = await readJson(req);
    return ctx.workspaces.changePassword({ id: params.id, oldPassword: body.oldPassword, newPassword: body.newPassword });
  });

  // ---------------------------------------------------------- dashboard

  router.get('/api/dashboard', () => ctx.dashboard());

  // ------------------------------------------------------- generic data

  router.get('/api/data/:collection', ({ params, query }) => {
    const runtime = requireCollection(params.collection);
    const opts = { limit: toInt(query.limit, 200), offset: toInt(query.offset, 0) };
    const filter = parseFilter(query);
    if (filter) opts.filter = filter;
    if (query.sort) opts.sort = { field: query.sort, dir: query.dir === 'desc' ? 'desc' : 'asc' };
    return runtime.store.list(params.collection, opts);
  });

  router.get('/api/data/:collection/:id', ({ params }) => {
    const runtime = requireCollection(params.collection);
    const doc = runtime.store.get(params.collection, params.id);
    if (!doc) throw new AppError('NOT_FOUND', 'Registro não encontrado.', { status: 404 });
    return doc;
  });

  router.post('/api/data/:collection', async ({ req, params }) => {
    const runtime = requireCollection(params.collection);
    const service = serviceFor(runtime, params.collection);
    if (!service) throw new AppError('FORBIDDEN', 'Coleção somente leitura pela API genérica.', { status: 403 });
    const body = await readJson(req);
    return { status: 201, body: service.create(body) };
  });

  router.patch('/api/data/:collection/:id', async ({ req, params }) => {
    const runtime = requireCollection(params.collection);
    const service = serviceFor(runtime, params.collection);
    if (!service) throw new AppError('FORBIDDEN', 'Coleção somente leitura pela API genérica.', { status: 403 });
    const body = await readJson(req);
    const patch = body.patch ?? body;
    const options = body.expectedVersion != null ? { expectedVersion: body.expectedVersion } : {};
    return service.update(params.id, patch, options);
  });

  router.post('/api/data/:collection/:id/archive', ({ params }) => {
    const runtime = requireCollection(params.collection);
    const service = serviceFor(runtime, params.collection);
    if (!service?.archive) throw new AppError('FORBIDDEN', 'Arquivamento não suportado.', { status: 403 });
    return service.archive(params.id);
  });

  router.delete('/api/data/:collection/:id', ({ params }) => {
    const runtime = requireCollection(params.collection);
    const service = serviceFor(runtime, params.collection);
    if (!service) throw new AppError('FORBIDDEN', 'Coleção somente leitura pela API genérica.', { status: 403 });
    return deleteVia(service, params.id);
  });

  // ------------------------------------------------------- knowledge base

  router.get('/api/kb/backlinks/:id', ({ params }) => rt().services.notes.backlinks(params.id));
  router.get('/api/kb/graph', () => rt().services.notes.graph());
  router.get('/api/kb/tags', () => rt().services.notes.tagIndex());
  router.get('/api/kb/broken', () => rt().services.notes.brokenLinks());
  router.get('/api/kb/orphans', () => rt().services.notes.orphans());
  router.get('/api/kb/versions/:id', ({ params }) => rt().services.notes.versions(params.id));

  // ------------------------------------------------------------ evidence

  router.post('/api/evidence/import', async ({ req }) => {
    const runtime = rt();
    const buffer = await readBody(req, 60 * 1024 * 1024);
    const evidence = await runtime.evidence.importEvidence({
      buffer,
      originalName: decodeHeader(req.headers['x-file-name'], 'arquivo'),
      declaredMime: req.headers['x-declared-mime'] ?? '',
      caseIds: headerList(req.headers['x-case-ids']),
      sourceId: req.headers['x-source-id'] || null,
      acquisitionMethod: req.headers['x-acquisition-method'] ? decodeHeader(req.headers['x-acquisition-method']) : null,
    });
    return { status: 201, body: evidence };
  });

  router.post('/api/evidence/:id/verify', ({ params }) => rt().evidence.verify(params.id));
  router.post('/api/evidence/:id/export', ({ params }) => rt().evidence.exportEvidence(params.id));

  // -------------------------------------------------------------- search

  router.get('/api/search', ({ query }) => ctx.freshSearch().query(query.q ?? '', { limit: toInt(query.limit, 100) }));

  router.post('/api/search/rebuild', () => {
    const runtime = rt();
    runtime.search.rebuild();
    runtime.searchSeq = runtime.store.seq;
    return runtime.search.stats();
  });

  // ------------------------------------------------------------ datasets

  router.post('/api/datasets/preview', async ({ req }) => {
    const buffer = await readBody(req, 110 * 1024 * 1024);
    return rt().datasets.preview({
      buffer,
      fileName: decodeHeader(req.headers['x-file-name'], 'dados.csv'),
      sheetName: req.headers['x-sheet-name'] ? decodeHeader(req.headers['x-sheet-name']) : null,
    });
  });

  router.post('/api/datasets/import', async ({ req }) => {
    const buffer = await readBody(req, 110 * 1024 * 1024);
    const dataset = rt().datasets.import({
      buffer,
      fileName: decodeHeader(req.headers['x-file-name'], 'dados.csv'),
      title: decodeHeader(req.headers['x-title'], 'Dataset importado'),
      caseIds: headerList(req.headers['x-case-ids']),
      sheetName: req.headers['x-sheet-name'] ? decodeHeader(req.headers['x-sheet-name']) : null,
    });
    return { status: 201, body: dataset };
  });

  router.get('/api/datasets/:id/rows', ({ params, query }) =>
    rt().datasets.rows(params.id, { limit: toInt(query.limit, 100), offset: toInt(query.offset, 0) }),
  );

  router.get('/api/datasets/:id/export.csv', ({ params }) => ({
    raw: { contentType: 'text/csv; charset=utf-8', body: rt().datasets.exportCsv(params.id), filename: 'dataset.csv' },
  }));

  router.get('/api/datasets/:id/export.xlsx', ({ params }) => ({
    raw: {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: rt().datasets.exportXlsx(params.id),
      filename: 'dataset.xlsx',
    },
  }));

  // ------------------------------------------------------------ reports

  router.get('/api/reports/templates', () => REPORT_TEMPLATES);

  router.post('/api/reports/generate', async ({ req }) => {
    const body = await readJson(req);
    return { status: 201, body: rt().reports.generate(body) };
  });

  router.get('/api/reports/:id/snapshots', ({ params }) => rt().reports.snapshots(params.id));

  router.get('/api/report-snapshots/:id/export', ({ params, query }) => {
    const format = query.format ?? 'markdown';
    const contentTypes = {
      markdown: 'text/markdown; charset=utf-8',
      html: 'text/html; charset=utf-8',
      json: 'application/json; charset=utf-8',
    };
    return {
      raw: {
        contentType: contentTypes[format] ?? 'text/plain; charset=utf-8',
        body: rt().reports.exportSnapshot(params.id, format),
        filename: `relatorio-${params.id}.${format === 'markdown' ? 'md' : format}`,
      },
    };
  });

  // ----------------------------------------------------------- matrices

  router.get('/api/matrices/claims/:id', ({ params }) => rt().services.claims.evidenceMatrix(params.id));
  router.get('/api/matrices/ach', ({ query }) => rt().services.hypotheses.ach(query.case || null));

  router.get('/api/timeline', ({ query }) =>
    rt().services.events.timeline({ caseId: query.case || null, limit: toInt(query.limit, 500) }),
  );

  router.get('/api/tasks/board', () => rt().services.tasks.board());
  router.get('/api/cases/:id/summary', ({ params }) => rt().services.cases.summary(params.id));

  // --------------------------------------------------------------- audit

  router.get('/api/audit', ({ query }) =>
    rt().store.list('audit_events', { sort: { field: 'seq', dir: 'desc' }, limit: Math.min(toInt(query.limit, 100), 1000) }),
  );

  router.get('/api/audit/verify', () => rt().audit.verify());

  router.get('/api/custody/:evidenceId', ({ params }) => {
    const runtime = rt();
    const events = runtime.store.list('custody_events', {
      filter: { evidenceId: params.evidenceId },
      sort: { field: 'seq', dir: 'asc' },
      limit: 1000,
    }).items;
    return { events, verification: runtime.evidence.verifyCustody(params.evidenceId) };
  });

  // ---------------------------------------------------------- governance

  router.get('/api/governance/expiring', ({ query }) => rt().governance.expiring({ now: query.now }));
  router.post('/api/governance/review', async ({ req }) => rt().governance.review(await readJson(req)));

  // -------------------------------------------------------------- backup

  router.get('/api/backups', () => rt().store.list('backup_records', { sort: { field: 'createdAt', dir: 'desc' }, limit: 200 }));
  router.post('/api/backups', async ({ req }) => rt().backups.createBackup(await readJson(req)));
  router.post('/api/backups/verify', async ({ req }) => rt().backups.verifyBackup(await readJson(req)));
  router.post('/api/backups/restore', async ({ req }) => rt().backups.restoreBackup(await readJson(req)));

  // --------------------------------------------------------- diagnostics

  router.get('/api/diagnostics', () => {
    const runtime = rt();
    const report = runtime.diagnostics.run();
    report.workspace = { id: runtime.workspace.id, name: runtime.workspace.name };
    return report;
  });

  // ------------------------------------------------------------ settings

  router.get('/api/settings', () =>
    rt().store.list('app_settings', { limit: 1000 }).items.map((s) => ({ key: s.id, value: s.value })),
  );

  router.put('/api/settings/:key', async ({ req, params }) => {
    const body = await readJson(req);
    const runtime = rt();
    const now = new Date().toISOString();
    return runtime.store.transaction((tx) => {
      const existing = tx.get('app_settings', params.key);
      const doc = existing
        ? tx.update('app_settings', params.key, { value: body.value, updatedAt: now })
        : tx.insert('app_settings', { id: params.key, value: body.value, updatedAt: now });
      runtime.audit.append({ action: 'settings.changed', objectCollection: 'app_settings', objectId: params.key }, { tx });
      return doc;
    });
  });

  // ------------------------------------------------------------- markdown

  router.post('/api/markdown', async ({ req }) => {
    const body = await readJson(req);
    if (typeof body.text !== 'string') throw new AppError('VALIDATION', 'Texto ausente.');
    return { html: renderMarkdown(body.text.slice(0, 2_000_000)) };
  });

  // ---------------------------------------------------------------- tools

  router.post('/api/tools/hash', async ({ req }) => {
    const buffer = await readBody(req, 60 * 1024 * 1024);
    const inspection = inspectBuffer(buffer, decodeHeader(req.headers['x-file-name'], ''), '');
    return { sha256: sha256Hex(buffer), size: buffer.length, inspection };
  });

  router.post('/api/tools/inspect', async ({ req }) => {
    const buffer = await readBody(req, 60 * 1024 * 1024);
    return inspectBuffer(buffer, decodeHeader(req.headers['x-file-name'], ''), '');
  });
}
