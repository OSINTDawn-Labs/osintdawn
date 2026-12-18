import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
let child;
let base;
let token;

before(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-api-'));
  child = spawn(process.execPath, ['backend/server.mjs'], {
    cwd: ROOT,
    env: { ...process.env, OSINTDAWN_HOME: home, OSINTDAWN_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  base = await new Promise((resolve, reject) => {
    let logs = '';
    const timeout = setTimeout(() => reject(new Error(`timeout do servidor: ${logs}`)), 30000);
    child.stdout.on('data', (chunk) => {
      logs += chunk;
      const match = /http:\/\/127\.0\.0\.1:(\d+)/.exec(logs);
      if (match) {
        clearTimeout(timeout);
        resolve(`http://127.0.0.1:${match[1]}`);
      }
    });
    child.stderr.on('data', (chunk) => {
      logs += chunk;
    });
    child.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`servidor encerrou (${code}): ${logs}`));
    });
  });
  const page = await (await fetch(`${base}/`)).text();
  const match = /name="dawn-token" content="([a-f0-9]+)"/.exec(page);
  token = match?.[1];
});

after(() => {
  child?.kill('SIGTERM');
});

async function api(method, route, body, headers = {}) {
  const res = await fetch(base + route, {
    method,
    headers: {
      'x-dawn-token': token,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  return { status: res.status, body: parsed };
}

test('serves the shell with a session token and rejects requests without it', async () => {
  assert.ok(token, 'token injetado na página');
  const unauthorized = await fetch(`${base}/api/status`);
  assert.equal(unauthorized.status, 401);
  const ok = await api('GET', '/api/status');
  assert.equal(ok.status, 200);
  assert.equal(ok.body.workspace, null);
});

test('rejects foreign Host headers (DNS rebinding)', async () => {
  const port = new URL(base).port;
  const status = await new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/api/status', headers: { host: 'evil.example', 'x-dawn-token': token } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 403);
});

test('full workspace and analysis lifecycle over HTTP', async () => {
  const created = await api('POST', '/api/workspaces', { name: 'API Workspace', password: 'senha forte 1' });
  assert.equal(created.status, 201);
  const wsId = created.body.workspace.id;
  assert.ok(created.body.recoveryKey);
  const status = await api('GET', '/api/status');
  assert.equal(status.body.workspace.id, wsId);
  const kase = await api('POST', '/api/data/cases', { title: 'Caso via API', status: 'in_analysis' });
  assert.equal(kase.status, 201);
  const list = await api('GET', '/api/data/cases');
  assert.equal(list.body.total, 1);
  const note = await api('POST', '/api/data/notes', { title: 'Nota API', content: 'Veja [[Caso via API]]' });
  assert.equal(note.status, 201);
  const graph = await api('GET', '/api/kb/graph');
  assert.ok(graph.body.nodes.length >= 2);
  const dash = await api('GET', '/api/dashboard');
  assert.equal(dash.body.counts.cases, 1);
  const search = await api('GET', '/api/search?q=caso');
  assert.ok(search.body.results.length >= 1);
  const audit = await api('GET', '/api/audit/verify');
  assert.equal(audit.body.ok, true);
  const diagnostics = await api('GET', '/api/diagnostics');
  assert.equal(diagnostics.body.audit.ok, true);
  const locked = await api('POST', `/api/workspaces/${wsId}/lock`);
  assert.equal(locked.body.locked, true);
  const reopen = await api('POST', `/api/workspaces/${wsId}/open`, { password: 'senha forte 1' });
  assert.equal(reopen.status, 200);
  const again = await api('GET', '/api/data/cases');
  assert.equal(again.body.total, 1);
});

test('evidence upload over raw body and dataset import', async () => {
  const buffer = Buffer.from('conteúdo textual de teste,linha\n1,2\n');
  const ev = await fetch(`${base}/api/evidence/import`, {
    method: 'POST',
    headers: {
      'x-dawn-token': token,
      'x-file-name': encodeURIComponent('teste.csv'),
      'x-declared-mime': 'text/csv',
      'content-type': 'application/octet-stream',
    },
    body: buffer,
  });
  assert.equal(ev.status, 201);
  const evidence = await ev.json();
  assert.equal(evidence.originalName, 'teste.csv');
  const verify = await api('POST', `/api/evidence/${evidence.id}/verify`);
  assert.equal(verify.body.ok, true);
  const ds = await fetch(`${base}/api/datasets/import`, {
    method: 'POST',
    headers: {
      'x-dawn-token': token,
      'x-file-name': 'dados.csv',
      'x-title': 'Planilha API',
      'content-type': 'application/octet-stream',
    },
    body: Buffer.from('a,b\n1,2\n3,4\n'),
  });
  assert.equal(ds.status, 201);
  const dataset = await ds.json();
  assert.equal(dataset.rows, 2);
  const rows = await api('GET', `/api/datasets/${dataset.id}/rows`);
  assert.equal(rows.body.items[1].b, '4');
});

test('path traversal in static serving is rejected', async () => {
  const res = await fetch(`${base}/..%2f..%2fpackage.json`);
  assert.equal(res.status, 404);
});
