/**
 * Owner sign-in: email + password (scrypt hash) + 6-digit authenticator code (TOTP, RFC 6238).
 * The session is an HMAC-signed cookie (no server-side storage), valid for OWNER_SESSION_HOURS.
 */
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb);
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

// ---- Passwords -------------------------------------------------------------------------------------
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  try {
    const actual = await scrypt(String(password || ''), Buffer.from(saltB64, 'base64'), expected.length,
      { N: Number(N), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// ---- Authenticator codes (TOTP) ----------------------------------------------------------------------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf) {
  let bits = 0, value = 0, out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text) {
  const clean = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret, time = Date.now(), step = 30) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 1000 / step)));
  const mac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  const code = (mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return String(code).padStart(6, '0');
}

/** Accepts the current code and the ones just before/after it (clock drift). */
export function verifyTotp(secret, code, time = Date.now()) {
  const given = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(given)) return false;
  return [-1, 0, 1].some((w) => {
    const expected = totp(secret, time + w * 30_000);
    return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
  });
}

export const newTotpSecret = () => base32Encode(randomBytes(20));

// ---- Session cookie ----------------------------------------------------------------------------------
export const SESSION_COOKIE = 'mg_owner';
const b64url = (s) => Buffer.from(s).toString('base64url');
const sign = (data, secret) => createHmac('sha256', secret).update(data).digest('base64url');

export function createSession(email, secret, hours) {
  const now = Date.now();
  const payload = b64url(JSON.stringify({ sub: email, iat: now, exp: now + hours * 3600_000 }));
  return `${payload}.${sign(payload, secret)}`;
}

export function readSession(token, secret, now = Date.now()) {
  const [payload, mac] = String(token || '').split('.');
  if (!payload || !mac) return null;
  const expected = sign(payload, secret);
  if (mac.length !== expected.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > now ? data : null;
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const raw = part.slice(i + 1).trim();
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(raw);
    } catch {
      out[part.slice(0, i).trim()] = raw; // malformed %-escape: keep as is (it will fail the signature check)
    }
  }
  return out;
}

// ---- Failed sign-in limiter ---------------------------------------------------------------------------
/** At most `max` failed attempts per key (IP) per window; successful sign-in clears the key. */
export function createLimiter({ max = 5, windowMs = 15 * 60_000 } = {}) {
  const fails = new Map();
  const live = (key, now) => (fails.get(key) || []).filter((t) => now - t < windowMs);
  return {
    blocked(key, now = Date.now()) {
      return live(key, now).length >= max;
    },
    fail(key, now = Date.now()) {
      fails.set(key, [...live(key, now), now]);
    },
    clear(key) {
      fails.delete(key);
    },
  };
}
