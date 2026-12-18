#!/usr/bin/env node
/**
 * Installs the owner-provided brand images into the canonical asset names.
 *
 * Usage:
 *   node scripts/install-brand.mjs <arquivo ou diretório> [...]
 *
 * Accepts the original names ("logo com tipografia.webp",
 * "logo sem tipografia.webp") or the canonical names. Files are copied
 * byte-for-byte (never re-encoded) and validated as WebP, with dimensions and
 * alpha reported. The build then picks them up automatically.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CANONICAL = {
  complete: 'osintdawn-logo-completo.webp',
  symbol: 'osintdawn-simbolo.webp',
};

/** Reads dimensions and alpha from a WebP header (VP8X, VP8L or VP8). */
export function readWebpInfo(buffer) {
  if (buffer.length < 30) throw new Error('Arquivo WebP curto demais.');
  if (buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WEBP') {
    throw new Error('Não é um arquivo WebP (cabeçalho RIFF/WEBP ausente).');
  }
  const chunk = buffer.subarray(12, 16).toString();
  if (chunk === 'VP8X') {
    const flags = buffer[20];
    return {
      format: 'VP8X',
      width: 1 + buffer.readUIntLE(24, 3),
      height: 1 + buffer.readUIntLE(27, 3),
      alpha: Boolean(flags & 0x10),
    };
  }
  if (chunk === 'VP8L') {
    if (buffer[20] !== 0x2f) throw new Error('WebP lossless inválido.');
    const bits = buffer.readUInt32LE(21);
    return { format: 'VP8L', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, alpha: Boolean((bits >> 28) & 1) };
  }
  if (chunk === 'VP8 ') {
    return { format: 'VP8', width: buffer.readUInt16LE(26) & 0x3fff, height: buffer.readUInt16LE(28) & 0x3fff, alpha: false };
  }
  throw new Error(`Chunk WebP desconhecido: ${chunk}`);
}

export function classify(name) {
  const lower = String(name).toLowerCase();
  if (/sem[\s_-]*tipografia|simbolo|symbol/.test(lower)) return 'symbol';
  if (/com[\s_-]*tipografia|logo[\s_-]*completo|complete/.test(lower)) return 'complete';
  return null;
}

export function installBrand(inputs, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const installed = [];
  for (const input of inputs) {
    const target = classify(path.basename(input));
    if (!target) {
      console.warn(`Ignorado (nome não reconhecido): ${input}`);
      continue;
    }
    const buffer = fs.readFileSync(input);
    const info = readWebpInfo(buffer);
    const destination = path.join(destDir, CANONICAL[target]);
    fs.copyFileSync(input, destination);
    const warnings = [];
    if (info.width !== info.height) warnings.push('imagem não é quadrada');
    if (!info.alpha) warnings.push('canal alpha não detectado');
    installed.push({ from: input, to: destination, ...info, warnings });
  }
  if (installed.length === 0) throw new Error('Nenhuma logo reconhecida. Use nomes contendo "com tipografia" e "sem tipografia".');
  return installed;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('Uso: node scripts/install-brand.mjs <arquivo ou diretório> [...]');
    process.exit(1);
  }
  const files = [];
  for (const arg of args) {
    const full = path.resolve(arg);
    if (!fs.existsSync(full)) {
      console.error(`Não encontrado: ${arg}`);
      process.exit(1);
    }
    if (fs.statSync(full).isDirectory()) {
      for (const entry of fs.readdirSync(full)) {
        if (/\.(webp|png|jpg|jpeg)$/i.test(entry)) files.push(path.join(full, entry));
      }
    } else {
      files.push(full);
    }
  }
  const installed = installBrand(files, path.join(root, 'assets', 'brand', 'source'));
  console.log('Logos instaladas (originais preservados, sem reencode):');
  for (const item of installed) {
    console.log(` - ${path.relative(root, item.to)} ← ${item.from} · ${item.width}×${item.height} · alpha: ${item.alpha ? 'sim' : 'NÃO'}${item.warnings.length ? ` · avisos: ${item.warnings.join(', ')}` : ''}`);
  }
  console.log('Agora rode "npm run build" para ativar a marca na interface.');
}
