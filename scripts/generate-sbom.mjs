#!/usr/bin/env node
/** Generates a CycloneDX 1.5 SBOM from the dependency audit and lockfile. */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const auditPath = path.join(root, 'licenses', 'dependency-audit.json');
const audit = fs.existsSync(auditPath) ? JSON.parse(fs.readFileSync(auditPath, 'utf8')) : null;

function deterministicUuid(seed) {
  const hex = createHash('sha256').update(seed).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const components = [];
for (const [key, entry] of Object.entries(lock.packages ?? {})) {
  if (!key || entry.link) continue;
  const name = entry.name ?? key.replace(/^node_modules\//, '');
  const audited = audit?.packages.find((p) => p.name === name && p.version === entry.version);
  components.push({
    type: 'library',
    name,
    version: entry.version,
    purl: `pkg:npm/${name.replace('@', '%40')}@${entry.version}`,
    scope: entry.dev ? 'optional' : 'required',
    licenses: [{ license: { id: audited?.resolvedLicense ?? entry.license ?? 'UNKNOWN' } }],
    properties: [
      { name: 'osintdawn:license-decision', value: audited?.decision ?? 'unaudited' },
    ],
  });
}

const sbom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${deterministicUuid(`osintdawn@${pkg.version}`)}`,
  version: 1,
  metadata: {
    tools: [{ vendor: 'OSINTDawn', name: 'generate-sbom', version: pkg.version }],
    component: {
      type: 'application',
      name: 'osintdawn',
      version: pkg.version,
      licenses: [{ license: { id: 'MIT' } }],
    },
  },
  components,
};

fs.writeFileSync(path.join(root, 'SBOM.cdx.json'), `${JSON.stringify(sbom, null, 2)}\n`);
console.log(`SBOM gerado com ${components.length} componente(s).`);
