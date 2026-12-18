import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontend = path.join(root, 'frontend');
const dist = path.join(frontend, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [path.join(frontend, 'src', 'main.js')],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  outfile: path.join(dist, 'app.js'),
  minify: false,
  sourcemap: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
});

fs.copyFileSync(path.join(frontend, 'index.html'), path.join(dist, 'index.html'));
fs.copyFileSync(path.join(frontend, 'styles', 'app.css'), path.join(dist, 'app.css'));

const brandDir = path.join(root, 'assets', 'brand');
const distBrand = path.join(dist, 'brand');
if (fs.existsSync(brandDir)) {
  fs.mkdirSync(distBrand, { recursive: true });
  for (const entry of fs.readdirSync(brandDir, { recursive: true })) {
    const full = path.join(brandDir, entry);
    if (fs.statSync(full).isFile() && /\.(webp|png|svg)$/i.test(entry)) {
      fs.mkdirSync(path.dirname(path.join(distBrand, entry)), { recursive: true });
      fs.copyFileSync(full, path.join(distBrand, entry));
    }
  }
}

console.log(`Frontend compilado em ${dist}`);
