import { createHash } from 'node:crypto';

/** JSON with recursively sorted keys, so equal values hash equally. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
}

export function sha256Hex(input) {
  return createHash('sha256').update(input).digest('hex');
}

export function hashObject(value) {
  return sha256Hex(canonicalJson(value));
}

export const GENESIS_HASH = sha256Hex('osintdawn:store:v1:genesis');
