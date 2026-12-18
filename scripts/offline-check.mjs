#!/usr/bin/env node
/**
 * Offline-by-construction check.
 *
 * Fails when application code gains a network egress path: absolute fetch
 * URLs, WebSocket/EventSource/beacon, http(s) client imports, DNS modules, or
 * remote resources in HTML/CSS. The local HTTP *server* is expected and
 * allowed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const violations = [];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git', 'LICENSES'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(mjs|js|jsx|html|css|json)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = [...walk(path.join(root, 'backend')), ...walk(path.join(root, 'frontend')), ...walk(path.join(root, 'shared'))];

const forbiddenPatterns = [
  { re: /\bfetch\s*\(\s*['"`]https?:\/\//, label: 'fetch com URL absoluta' },
  { re: /\bnew\s+WebSocket\s*\(/, label: 'WebSocket' },
  { re: /\bnew\s+EventSource\s*\(/, label: 'EventSource' },
  { re: /navigator\.sendBeacon\s*\(/, label: 'sendBeacon' },
  { re: /from\s+['"](node:)?https['"]/, label: 'cliente HTTPS' },
  { re: /from\s+['"](node:)?(net|dns|tls|dgram)['"]/, label: 'módulo de rede' },
  { re: /from\s+['"](axios|node-fetch|got|superagent|undici)['"]/, label: 'biblioteca de rede' },
  { re: /\bXMLHttpRequest\b/, label: 'XMLHttpRequest' },
  { re: /require\s*\(\s*['"]child_process['"]\s*\)/, label: 'child_process' },
];

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const isLocalServer = path.relative(root, file) === path.join('backend', 'server.mjs');
  if (!isLocalServer && /from\s+['"]node:http['"]/.test(text)) violations.push(`${path.relative(root, file)}: cliente HTTP fora do servidor local`);
  for (const { re, label } of forbiddenPatterns) {
    if (re.test(text)) violations.push(`${path.relative(root, file)}: ${label}`);
  }
}

// Remote resources in the HTML shell or CSS.
for (const file of [...walk(path.join(root, 'frontend')).filter((f) => /\.(html|css)$/.test(f))]) {
  const text = fs.readFileSync(file, 'utf8');
  const remote = text.match(/(src|href)\s*=\s*["']https?:\/\/[^"']+["']|url\(\s*['"]?https?:\/\//g);
  if (remote) violations.push(`${path.relative(root, file)}: recurso remoto ${remote.join(', ')}`);
}

// The local server must bind loopback only.
const serverText = fs.readFileSync(path.join(root, 'backend', 'server.mjs'), 'utf8');
if (!/listen\([^)]*'127\.0\.0\.1'/.test(serverText)) violations.push('backend/server.mjs: servidor não escuta exclusivamente em 127.0.0.1');

if (violations.length) {
  console.error('VERIFICAÇÃO OFFLINE REPROVADA:');
  for (const v of violations) console.error(` - ${v}`);
  process.exit(1);
}
console.log(`Verificação offline aprovada: ${files.length} arquivos, nenhum caminho de saída de rede.`);
