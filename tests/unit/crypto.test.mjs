import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveKey,
  createKeyring,
  unlockKeyring,
  createEncryptor,
  changePassword,
  encodeRecoveryKey,
  decodeRecoveryKey,
  FAST_KDF,
} from '../../backend/src/security/crypto.mjs';

test('key derivation is deterministic per password+salt and unique per salt', () => {
  const salt = new Uint8Array(16).fill(7);
  const a = deriveKey('senha correta', salt, FAST_KDF);
  const b = deriveKey('senha correta', salt, FAST_KDF);
  const c = deriveKey('senha correta', new Uint8Array(16).fill(8), FAST_KDF);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.length, 32);
});

test('encryptor roundtrips and rejects wrong key or tampering', () => {
  const key = new Uint8Array(32).fill(1);
  const other = new Uint8Array(32).fill(2);
  const enc = createEncryptor(key);
  const plaintext = Buffer.from('evidência confidencial — linha 1\nlinha 2');
  const sealed = enc.encrypt(plaintext);
  assert.notDeepEqual(sealed, plaintext);
  assert.deepEqual(Buffer.from(enc.decrypt(sealed)), plaintext);
  // nonce must differ between calls
  assert.notDeepEqual(enc.encrypt(plaintext), enc.encrypt(plaintext));
  assert.throws(() => createEncryptor(other).decrypt(sealed));
  const tampered = Buffer.from(sealed);
  tampered[tampered.length - 1] ^= 0xff;
  assert.throws(() => enc.decrypt(tampered));
});

test('keyring unlocks with the right password only and keeps the data key stable', () => {
  const { keyring } = createKeyring({ password: 'minha senha forte', kdf: FAST_KDF });
  const unlocked = unlockKeyring({ keyring, password: 'minha senha forte' });
  assert.equal(unlocked.length, 32);
  assert.deepEqual(unlocked, unlockKeyring({ keyring, password: 'minha senha forte' }));
  assert.throws(() => unlockKeyring({ keyring, password: 'senha errada' }));
  assert.equal(keyring.kdf.algorithm, 'argon2id');
  assert.ok(keyring.kdf.salt);
});

test('password change rewraps the same data key and invalidates the old password', () => {
  const { keyring } = createKeyring({ password: 'senha antiga', kdf: FAST_KDF });
  const dataKey = unlockKeyring({ keyring, password: 'senha antiga' });
  const rotated = changePassword({ keyring, oldPassword: 'senha antiga', newPassword: 'senha nova', kdf: FAST_KDF });
  assert.deepEqual(unlockKeyring({ keyring: rotated, password: 'senha nova' }), dataKey);
  assert.throws(() => unlockKeyring({ keyring: rotated, password: 'senha antiga' }));
  assert.throws(() => changePassword({ keyring, oldPassword: 'senha errada', newPassword: 'x', kdf: FAST_KDF }));
});

test('recovery keys are self-checking', () => {
  const raw = new Uint8Array(32).fill(9);
  const encoded = encodeRecoveryKey(raw);
  assert.match(encoded, /^[0-9A-HJKMNP-TV-Z-]+$/);
  assert.deepEqual(new Uint8Array(decodeRecoveryKey(encoded)), raw);
  const broken = encoded.slice(0, 10) + (encoded[10] === 'A' ? 'B' : 'A') + encoded.slice(11);
  assert.throws(() => decodeRecoveryKey(broken));
  assert.throws(() => decodeRecoveryKey('curta'));
});

test('recovery key wraps the data key as a second unlock path', () => {
  const { keyring, recoveryKey } = createKeyring({ password: 'senha forte', kdf: FAST_KDF, withRecoveryKey: true });
  assert.ok(recoveryKey);
  assert.ok(keyring.recovery.wrappedKey);
  const dataKey = unlockKeyring({ keyring, password: 'senha forte' });
  const viaRecovery = unlockKeyring({ keyring, recoveryKey });
  assert.deepEqual(viaRecovery, dataKey);
});
