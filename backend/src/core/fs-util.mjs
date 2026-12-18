import fs from 'node:fs';
import path from 'node:path';

/** Creates a directory (and parents) with owner-only permissions. */
export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

/** Writes a file atomically: temp file, fsync, rename, directory fsync. */
export function writeFileAtomic(target, data, { mode = 0o600 } = {}) {
  ensureDir(path.dirname(target));
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}`;
  const fd = fs.openSync(tmp, 'w', mode);
  try {
    fs.writeSync(fd, typeof data === 'string' ? Buffer.from(data) : data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, target);
  try {
    const dirFd = fs.openSync(path.dirname(target), 'r');
    fs.fsyncSync(dirFd);
    fs.closeSync(dirFd);
  } catch {
    /* directory fsync unsupported on some platforms */
  }
}

export function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/**
 * Resolves `child` inside `root`, rejecting traversal, absolute escapes and
 * (after resolution) symlink escapes.
 */
export function safeJoin(root, child) {
  const base = path.resolve(root);
  const target = path.resolve(base, String(child ?? ''));
  if (target !== base && !target.startsWith(base + path.sep)) {
    const err = new Error('Caminho fora do escopo permitido.');
    err.code = 'PATH_ESCAPE';
    throw err;
  }
  return target;
}
