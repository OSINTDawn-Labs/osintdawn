import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { AppError } from '../core/errors.mjs';
import { ensureDir } from '../core/fs-util.mjs';
import { sha256Hex } from '../store/hash-chain.mjs';

/**
 * Content-addressed, encrypted object storage for evidence originals and
 * derivatives. File names are plain SHA-256 hashes; content is sealed with the
 * workspace data key. A read always re-verifies the hash of the decrypted
 * bytes, so silent corruption or substitution is detected.
 */
export class ObjectVault {
  constructor({ dir, encryptor }) {
    if (!encryptor) throw new Error('ObjectVault requer encryptor.');
    this.dir = path.resolve(dir);
    this.encryptor = encryptor;
    this.quarantineDir = path.join(this.dir, 'quarantine');
    ensureDir(this.dir);
    ensureDir(this.quarantineDir);
  }

  _checkHash(sha256) {
    if (!/^[a-f0-9]{64}$/.test(String(sha256))) throw new AppError('VALIDATION', 'Hash de objeto inválido.');
  }

  objectPath(sha256) {
    this._checkHash(sha256);
    return path.join(this.dir, sha256.slice(0, 2), sha256.slice(2, 4), `${sha256}.dawn`);
  }

  has(sha256) {
    return fs.existsSync(this.objectPath(sha256));
  }

  /** Seals and stores a buffer. Returns `{ sha256, size, deduplicated }`. */
  put(buffer) {
    const data = Buffer.from(buffer);
    const sha256 = sha256Hex(data);
    const target = this.objectPath(sha256);
    if (fs.existsSync(target)) return { sha256, size: data.length, deduplicated: true };
    ensureDir(path.dirname(target));
    const sealed = this.encryptor.encrypt(data);
    const staging = path.join(this.quarantineDir, `${randomUUID()}.q`);
    const fd = fs.openSync(staging, 'w', 0o600);
    try {
      fs.writeSync(fd, sealed);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(staging, target);
    return { sha256, size: data.length, deduplicated: false };
  }

  /** Reads and authenticates an object. Throws INTEGRITY on any mismatch. */
  get(sha256) {
    const file = this.objectPath(sha256);
    if (!fs.existsSync(file)) throw new AppError('NOT_FOUND', 'Objeto não encontrado no cofre.', { status: 404 });
    let plain;
    try {
      plain = this.encryptor.decrypt(fs.readFileSync(file));
    } catch (err) {
      throw new AppError('INTEGRITY', 'Objeto corrompido ou adulterado (falha de autenticação).', { cause: err });
    }
    if (sha256Hex(plain) !== sha256) {
      throw new AppError('INTEGRITY', 'Hash do objeto não corresponde ao esperado.');
    }
    return plain;
  }

  /** Non-throwing verification used by diagnostics and evidence checks. */
  verify(sha256) {
    try {
      this.get(sha256);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message, code: err.code };
    }
  }

  listObjects() {
    const out = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (full === this.quarantineDir) continue;
          walk(full);
        } else if (entry.name.endsWith('.dawn')) {
          const stat = fs.statSync(full);
          out.push({ sha256: entry.name.slice(0, 64), size: stat.size, path: full });
        }
      }
    };
    walk(this.dir);
    return out;
  }

  usage() {
    const objects = this.listObjects();
    return { objects: objects.length, bytes: objects.reduce((sum, o) => sum + o.size, 0) };
  }

  /** Leftover staging files from crashed imports, surfaced by diagnostics. */
  quarantineLeftovers() {
    return fs.readdirSync(this.quarantineDir).map((name) => path.join(this.quarantineDir, name));
  }
}
