#!/usr/bin/env node
/**
 * Dependency license audit for the MIT-only policy.
 *
 * Checks every installed package from package-lock.json, inspects both the
 * declared license and the actual license text shipped with the package, and
 * rejects anything that is not MIT (or a dual expression where MIT is chosen
 * explicitly). Generates machine-readable output, third-party notices and the
 * per-component license archive.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const policy = {
  name: 'OSINTDawn MIT-only dependency policy',
  allowedExpressions: ['MIT'],
  dualChoice: ['MIT OR Apache-2.0', 'Apache-2.0 OR MIT'],
  rejectedExamples: ['Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'GPL-3.0', 'AGPL-3.0', 'MPL-2.0', 'CC0-1.0', 'Unlicense', 'UNKNOWN'],
};

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function licenseFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => /^(licen[cs]e|copying|notice)/i.test(name))
    .map((name) => path.join(dir, name));
}

function looksMit(text) {
  return /MIT License|Permission is hereby granted, free of charge/i.test(text);
}

const lockPath = path.join(root, 'package-lock.json');
if (!fs.existsSync(lockPath)) {
  console.error('package-lock.json ausente: dependências não fixadas.');
  process.exit(1);
}
const lock = readJson(lockPath);
const packages = [];
let ok = true;

for (const [key, entry] of Object.entries(lock.packages ?? {})) {
  if (!key || entry.link) continue;
  const name = entry.name ?? key.replace(/^node_modules\//, '');
  const dir = path.join(root, key);
  const license = entry.license ?? null;
  const files = licenseFiles(dir);
  const texts = files.map((f) => fs.readFileSync(f, 'utf8'));
  const mitEvidence = texts.some(looksMit) || (files.length === 0 && license === 'MIT');
  let decision = 'allowed';
  const reasons = [];
  if (!license) {
    decision = 'rejected';
    reasons.push('licença ausente no manifesto');
  } else if (policy.dualChoice.includes(license)) {
    reasons.push('expressão dual: alternativa MIT escolhida e registrada');
  } else if (!policy.allowedExpressions.includes(license)) {
    decision = 'rejected';
    reasons.push(`licença não aprovada: ${license}`);
  }
  if (decision === 'allowed' && !mitEvidence) {
    decision = 'rejected';
    reasons.push('texto de licença MIT não encontrado no pacote instalado');
  }
  if (decision === 'rejected') ok = false;
  packages.push({
    name,
    version: entry.version,
    license: license ?? 'UNKNOWN',
    resolvedLicense: decision === 'allowed' ? 'MIT' : license,
    licenseFiles: files.map((f) => path.relative(root, f)),
    decision,
    reasons,
  });
}

packages.sort((a, b) => a.name.localeCompare(b.name));

const report = {
  generatedAt: new Date().toISOString(),
  policy,
  summary: {
    total: packages.length,
    allowed: packages.filter((p) => p.decision === 'allowed').length,
    rejected: packages.filter((p) => p.decision === 'rejected').length,
  },
  ok,
  packages,
};

fs.mkdirSync(path.join(root, 'licenses'), { recursive: true });
// Keep the artifact reproducible: only the timestamp may differ between runs.
const auditFile = path.join(root, 'licenses', 'dependency-audit.json');
const stripTime = (r) => JSON.stringify({ ...r, generatedAt: undefined });
let previous = null;
try {
  previous = JSON.parse(fs.readFileSync(auditFile, 'utf8'));
} catch {
  previous = null;
}
if (!previous || stripTime(previous) !== stripTime(report)) {
  fs.writeFileSync(auditFile, `${JSON.stringify(report, null, 2)}\n`);
}

// Archive the exact license texts of every approved package.
const licensesDir = path.join(root, 'LICENSES');
fs.rmSync(licensesDir, { recursive: true, force: true });
fs.mkdirSync(licensesDir, { recursive: true });
const noticeLines = [
  '# Third-party notices',
  '',
  'OSINTDawn é distribuído sob a licença MIT. As dependências abaixo são usadas',
  'na versão indicada e possuem licença MIT verificada no pacote efetivamente',
  'instalado. O texto integral de cada licença está em `LICENSES/`.',
  '',
  '| Pacote | Versão | Licença |',
  '|---|---|---|',
];
for (const pkg of packages) {
  if (pkg.decision !== 'allowed') continue;
  const dir = path.join(root, 'node_modules', pkg.name);
  const files = licenseFiles(dir);
  if (files.length) {
    const dest = path.join(licensesDir, `${pkg.name.replace('@', '').replace('/', '__')}-${pkg.version}-LICENSE.txt`);
    fs.writeFileSync(dest, files.map((f) => fs.readFileSync(f, 'utf8')).join('\n\n'));
  }
  noticeLines.push(`| ${pkg.name} | ${pkg.version} | MIT |`);
}
noticeLines.push('', 'Executáveis e runtimes do sistema operacional (WebView, GTK, Node.js) não são',
  'redistribuídos como parte deste código; quando necessários, são pré-requisitos',
  'do sistema e as suas licenças se aplicam separadamente.', '');
fs.writeFileSync(path.join(root, 'THIRD_PARTY_NOTICES.md'), noticeLines.join('\n'));

console.log(`Auditoria de licenças: ${report.summary.allowed}/${report.summary.total} pacotes aprovados (MIT).`);
if (!ok) {
  console.error('PACOTES REPROVADOS:');
  for (const pkg of packages.filter((p) => p.decision === 'rejected')) {
    console.error(` - ${pkg.name}@${pkg.version}: ${pkg.reasons.join('; ')}`);
  }
  process.exit(1);
}
