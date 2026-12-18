import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { AppContext } from './src/http/context.mjs';
import { Router } from './src/http/router.mjs';
import { registerRoutes } from './src/http/routes.mjs';
import { sendJson, sendRaw } from './src/http/body.mjs';
import { AppError } from './src/core/errors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const APP_VERSION = pkg.version;

const dataDir = process.env.OSINTDAWN_HOME
  ? path.resolve(process.env.OSINTDAWN_HOME)
  : path.join(os.homedir(), '.local', 'share', 'osintdawn');
const frontendDist = path.join(root, 'frontend', 'dist');
const requestedPort = Number(process.env.OSINTDAWN_PORT ?? process.argv[2] ?? 0) || 0;

const ctx = new AppContext({ dataDir, appVersion: APP_VERSION });
const router = new Router();
registerRoutes(router, ctx);
const sessionToken = randomBytes(32).toString('hex');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': CSP,
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), usb=()',
  'Cache-Control': 'no-store',
};

let boundPort = requestedPort;
const allowedHosts = () => [`127.0.0.1:${boundPort}`, `localhost:${boundPort}`, `[::1]:${boundPort}`];
const allowedOrigins = () => [`http://127.0.0.1:${boundPort}`, `http://localhost:${boundPort}`];

function errorStatus(err) {
  if (err?.status) return err.status;
  switch (err?.code) {
    case 'VALIDATION':
      return 400;
    case 'UNAUTHORIZED':
      return 401;
    case 'FORBIDDEN':
      return 403;
    case 'NOT_FOUND':
      return 404;
    case 'CONFLICT':
    case 'REF_IN_USE':
    case 'REF_NOT_FOUND':
    case 'UNIQUE_VIOLATION':
      return 409;
    case 'LIMIT_EXCEEDED':
      return 413;
    case 'LOCKED':
    case 'NEEDS_KEY':
      return 423;
    default:
      return 500;
  }
}

function serveStatic(req, res, url) {
  const index = path.join(frontendDist, 'index.html');
  if (!fs.existsSync(index)) {
    sendRaw(
      res,
      503,
      'text/plain; charset=utf-8',
      'Interface não compilada. Execute "npm run build" antes de iniciar o OSINTDawn.\n',
    );
    return;
  }
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
  const base = fs.realpathSync(frontendDist);
  const target = path.resolve(base, `.${path.posix.normalize(`/${rel}`)}`);
  if (target !== base && !target.startsWith(base + path.sep)) {
    sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' } });
    return;
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' } });
    return;
  }
  const real = fs.realpathSync(target);
  if (real !== base && !real.startsWith(base + path.sep)) {
    sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Recurso não encontrado.' } });
    return;
  }
  let content = fs.readFileSync(real);
  if (path.basename(real) === 'index.html') {
    content = Buffer.from(content.toString('utf8').replaceAll('%DAWN_TOKEN%', sessionToken));
  }
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(real).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': content.length,
  });
  res.end(content);
}

const server = http.createServer(async (req, res) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  const host = req.headers.host ?? '';
  if (!allowedHosts().includes(host)) {
    sendJson(res, 403, { error: { code: 'FORBIDDEN', message: 'Host não permitido.' } });
    return;
  }
  let url;
  try {
    url = new URL(req.url, `http://${host}`);
  } catch {
    sendJson(res, 400, { error: { code: 'VALIDATION', message: 'Requisição inválida.' } });
    return;
  }

  if (!url.pathname.startsWith('/api/')) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: { code: 'FORBIDDEN', message: 'Método não permitido.' } });
      return;
    }
    serveStatic(req, res, url);
    return;
  }

  if (req.headers['x-dawn-token'] !== sessionToken) {
    sendJson(res, 401, { error: { code: 'UNAUTHORIZED', message: 'Token de sessão ausente ou inválido.' } });
    return;
  }
  const origin = req.headers.origin;
  if (origin && !allowedOrigins().includes(origin)) {
    sendJson(res, 403, { error: { code: 'FORBIDDEN', message: 'Origem não permitida.' } });
    return;
  }
  const match = router.match(req.method, url.pathname);
  if (!match) {
    sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Rota não encontrada.' } });
    return;
  }
  try {
    const result = await match.handler({
      req,
      params: match.params,
      query: Object.fromEntries(url.searchParams),
      ctx,
    });
    if (result && typeof result === 'object' && result.raw) {
      const headers = {};
      if (result.raw.filename) headers['Content-Disposition'] = `attachment; filename="${String(result.raw.filename).replace(/[^\w.-]/g, '_')}"`;
      sendRaw(res, 200, result.raw.contentType, result.raw.body, headers);
    } else if (result && typeof result === 'object' && 'status' in result && 'body' in result) {
      sendJson(res, result.status, result.body);
    } else {
      sendJson(res, 200, result ?? null);
    }
  } catch (err) {
    const status = errorStatus(err);
    if (status >= 500) console.error('[osintdawn]', err?.message ?? err);
    const message = err instanceof AppError || status < 500 ? err.message : 'Erro interno do servidor.';
    sendJson(res, status, { error: { code: err?.code ?? 'INTERNAL', message, details: err?.details ?? null } });
  }
});

function shutdown() {
  try {
    ctx.lock();
  } catch {
    /* best effort */
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(requestedPort, '127.0.0.1', () => {
  boundPort = server.address().port;
  console.log(`OSINTDawn v${APP_VERSION} disponível em http://127.0.0.1:${boundPort}`);
  console.log(`Dados locais em: ${dataDir}`);
});
