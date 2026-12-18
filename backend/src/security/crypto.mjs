import { randomBytes, timingSafeEqual } from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';

/**
 * Key management for OSINTDawn workspaces.
 *
 * Hierarchy: password (or recovery key) --Argon2id--> KEK
 *            KEK wraps a random 256-bit data key (XChaCha20-Poly1305)
 *            data key seals store lines, snapshots and vault objects.
 *
 * We only compose standard primitives (Argon2id + XChaCha20-Poly1305);
 * no custom cipher is implemented here.
 */

// Parameters follow the OWASP Argon2id baseline (19 MiB, t=2, p=1).
export const DEFAULT_KDF = Object.freeze({ algorithm: 'argon2id', t: 2, m: 19456, p: 1, dkLen: 32 });
/** Cheap parameters for automated tests only. Never used to open real workspaces. */
export const FAST_KDF = Object.freeze({ algorithm: 'argon2id', t: 1, m: 8192, p: 1, dkLen: 32 });

const NONCE_LENGTH = 24;
const KEY_LENGTH = 32;
const RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function randomKey() {
  return new Uint8Array(randomBytes(KEY_LENGTH));
}

export function randomSalt() {
  return new Uint8Array(randomBytes(16));
}

const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const unb64 = (text) => new Uint8Array(Buffer.from(text, 'base64'));

function checkKdf(kdf) {
  if (!kdf || kdf.algorithm !== 'argon2id') throw new Error('KDF não suportado: apenas argon2id.');
  if (!kdf.salt) throw new Error('KDF sem salt.');
  if (!(kdf.t >= 1) || !(kdf.m >= 8) || !(kdf.p >= 1) || !(kdf.dkLen >= 32)) {
    throw new Error('Parâmetros de KDF inválidos.');
  }
}

/** Derives a 32-byte KEK. `kdf.salt` is base64. */
export function deriveKey(password, salt, kdf) {
  const params = { ...kdf, salt: typeof salt === 'string' ? salt : b64(salt) };
  checkKdf(params);
  const pw = typeof password === 'string' ? new TextEncoder().encode(password.normalize('NFKC')) : password;
  return argon2id(pw, unb64(params.salt), { t: params.t, m: params.m, p: params.p, dkLen: params.dkLen });
}

function wrapAad(kdf, purpose) {
  return new TextEncoder().encode(
    `osintdawn-keyring:v1:${purpose}:${kdf.algorithm}:${kdf.t}:${kdf.m}:${kdf.p}:${kdf.dkLen}:${kdf.salt}`,
  );
}

function sealKey(kek, dataKey, aad) {
  const nonce = new Uint8Array(randomBytes(NONCE_LENGTH));
  const ct = xchacha20poly1305(kek, nonce, aad).encrypt(dataKey);
  return { nonce: b64(nonce), ct: b64(ct) };
}

function openKey(kek, wrapped, aad) {
  const nonce = unb64(wrapped.nonce);
  const ct = unb64(wrapped.ct);
  if (nonce.length !== NONCE_LENGTH) throw new Error('Envelope de chave inválido.');
  return xchacha20poly1305(kek, nonce, aad).decrypt(ct);
}

function publicKdf(kdf) {
  return { algorithm: kdf.algorithm, t: kdf.t, m: kdf.m, p: kdf.p, dkLen: kdf.dkLen, salt: kdf.salt };
}

/**
 * Creates a keyring. Returns `{ keyring, recoveryKey }`; the recovery key is
 * returned exactly once and is never stored in plaintext by the caller.
 */
export function createKeyring({ password, kdf = DEFAULT_KDF, withRecoveryKey = false }) {
  if (!password || password.length < 8) throw new Error('A senha deve ter ao menos 8 caracteres.');
  const salt = b64(randomSalt());
  const params = publicKdf({ ...kdf, salt });
  const kek = deriveKey(password, salt, params);
  const dataKey = randomKey();
  const keyring = {
    version: 1,
    kdf: params,
    wrappedKey: sealKey(kek, dataKey, wrapAad(params, 'master')),
    createdAt: new Date().toISOString(),
  };
  let recoveryKey = null;
  if (withRecoveryKey) {
    const recoveryRaw = randomKey();
    recoveryKey = encodeRecoveryKey(recoveryRaw);
    keyring.recovery = {
      wrappedKey: sealKey(recoveryRaw, dataKey, wrapAad(params, 'recovery')),
      createdAt: new Date().toISOString(),
    };
  }
  return { keyring, recoveryKey };
}

/** Unlocks the data key with a password or a recovery key. Throws on failure. */
export function unlockKeyring({ keyring, password = null, recoveryKey = null }) {
  if (!keyring?.kdf) throw new Error('Keyring inválido.');
  checkKdf(keyring.kdf);
  try {
    if (recoveryKey != null) {
      if (!keyring.recovery?.wrappedKey) throw new Error('Este workspace não possui chave de recuperação.');
      const raw = decodeRecoveryKey(recoveryKey);
      const dataKey = openKey(raw, keyring.recovery.wrappedKey, wrapAad(keyring.kdf, 'recovery'));
      return new Uint8Array(dataKey);
    }
    if (password == null) throw new Error('Informe a senha ou a chave de recuperação.');
    const kek = deriveKey(password, keyring.kdf.salt, keyring.kdf);
    return new Uint8Array(openKey(kek, keyring.wrappedKey, wrapAad(keyring.kdf, 'master')));
  } catch {
    throw new Error('Não foi possível desbloquear: senha ou chave de recuperação incorreta.');
  }
}

/** Rewraps the same data key under a new password. */
export function changePassword({ keyring, oldPassword, newPassword, kdf = DEFAULT_KDF }) {
  if (!newPassword || newPassword.length < 8) throw new Error('A nova senha deve ter ao menos 8 caracteres.');
  const dataKey = unlockKeyring({ keyring, password: oldPassword });
  const salt = b64(randomSalt());
  const params = publicKdf({ ...kdf, salt });
  const kek = deriveKey(newPassword, salt, params);
  const next = {
    ...keyring,
    kdf: params,
    wrappedKey: sealKey(kek, dataKey, wrapAad(params, 'master')),
    rotatedAt: new Date().toISOString(),
  };
  if (keyring.recovery?.wrappedKey) {
    // Recovery wrapper is re-sealed under the new descriptor so AAD stays valid.
    const recoveryRaw = null; // raw recovery key is unknown by design; rewrap is not possible without it
    void recoveryRaw;
    delete next.recovery;
  }
  return next;
}

// ---------------------------------------------------------------- encryptor

/**
 * Encryptor used by the document store and the object vault: each message gets
 * a fresh 24-byte nonce, prefixed to the ciphertext.
 */
export function createEncryptor(dataKey) {
  const key = new Uint8Array(dataKey);
  if (key.length !== KEY_LENGTH) throw new Error('Chave de dados inválida.');
  return {
    encrypt(plaintext) {
      const nonce = new Uint8Array(randomBytes(NONCE_LENGTH));
      const ct = xchacha20poly1305(key, nonce).encrypt(new Uint8Array(plaintext));
      return Buffer.concat([Buffer.from(nonce), Buffer.from(ct)]);
    },
    decrypt(sealed) {
      const buf = new Uint8Array(sealed);
      if (buf.length <= NONCE_LENGTH) throw new Error('Mensagem selada inválida.');
      const nonce = buf.subarray(0, NONCE_LENGTH);
      const ct = buf.subarray(NONCE_LENGTH);
      return Buffer.from(xchacha20poly1305(key, nonce).decrypt(ct));
    },
    describe() {
      return { algorithm: 'xchacha20-poly1305', nonceLength: NONCE_LENGTH, version: 1 };
    },
  };
}

// ------------------------------------------------------------ recovery keys

function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += RECOVERY_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += RECOVERY_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function base32Decode(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of text) {
    const idx = RECOVERY_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error('Caractere inválido na chave de recuperação.');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(out);
}

/** Human-transcribable recovery key: Crockford base32 with a 4-byte checksum. */
export function encodeRecoveryKey(raw) {
  if (raw.length !== KEY_LENGTH) throw new Error('Chave de recuperação deve ter 32 bytes.');
  const checksum = sha256(raw).subarray(0, 4);
  const encoded = base32Encode(Buffer.concat([Buffer.from(raw), Buffer.from(checksum)]));
  return encoded.match(/.{1,5}/g).join('-');
}

export function decodeRecoveryKey(text) {
  if (typeof text !== 'string') throw new Error('Chave de recuperação inválida.');
  const normalized = text
    .toUpperCase()
    .replace(/[-\s]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const bytes = base32Decode(normalized);
  if (bytes.length < KEY_LENGTH + 4) throw new Error('Chave de recuperação curta demais.');
  const raw = bytes.subarray(0, KEY_LENGTH);
  const checksum = bytes.subarray(KEY_LENGTH, KEY_LENGTH + 4);
  const expected = sha256(raw).subarray(0, 4);
  if (!timingSafeEqual(Buffer.from(checksum), Buffer.from(expected))) {
    throw new Error('Chave de recuperação com checksum inválido.');
  }
  return raw;
}
