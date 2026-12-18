import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { readWebpInfo, classify, installBrand, CANONICAL } from '../../scripts/install-brand.mjs';

function syntheticWebp({ width = 1254, height = 1254, alpha = true } = {}) {
  const buffer = Buffer.alloc(30);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(22, 4);
  buffer.write('WEBP', 8);
  buffer.write('VP8X', 12);
  buffer.writeUInt32LE(10, 16);
  buffer[20] = alpha ? 0x10 : 0x00;
  buffer.writeUIntLE(width - 1, 24, 3);
  buffer.writeUIntLE(height - 1, 27, 3);
  return buffer;
}

test('parses WebP dimensions and alpha from the VP8X header', () => {
  const info = readWebpInfo(syntheticWebp());
  assert.deepEqual(info, { format: 'VP8X', width: 1254, height: 1254, alpha: true });
  const noAlpha = readWebpInfo(syntheticWebp({ width: 512, height: 512, alpha: false }));
  assert.equal(noAlpha.width, 512);
  assert.equal(noAlpha.alpha, false);
});

test('rejects non-WebP data', () => {
  assert.throws(() => readWebpInfo(Buffer.from('not an image at all, definitely not webp')));
  assert.throws(() => readWebpInfo(Buffer.alloc(4)));
});

test('classifies the owner file names', () => {
  assert.equal(classify('logo com tipografia.webp'), 'complete');
  assert.equal(classify('logo sem tipografia.webp'), 'symbol');
  assert.equal(classify('osintdawn-logo-completo.webp'), 'complete');
  assert.equal(classify('osintdawn-simbolo.webp'), 'symbol');
  assert.equal(classify('random.png'), null);
});

test('installs originals byte-for-byte under canonical names', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dawn-brand-'));
  const source = path.join(dir, 'logo sem tipografia.webp');
  const bytes = syntheticWebp();
  fs.writeFileSync(source, bytes);
  const dest = path.join(dir, 'dest');
  const [installed] = installBrand([source], dest);
  assert.equal(installed.width, 1254);
  assert.equal(path.basename(installed.to), CANONICAL.symbol);
  assert.deepEqual(fs.readFileSync(installed.to), bytes);
});
