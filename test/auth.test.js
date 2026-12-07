import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  base32Decode, base32Encode, createLimiter, createSession, hashPassword, newTotpSecret, parseCookies,
  readSession, totp, verifyPassword, verifyTotp,
} from '../src/auth.js';

test('password hash verifies only the right password', async () => {
  const stored = await hashPassword('correct horse battery');
  assert.match(stored, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword('correct horse battery', stored), true);
  assert.equal(await verifyPassword('wrong', stored), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
  assert.equal(await verifyPassword(undefined, stored), false);
});

test('TOTP matches the RFC 6238 SHA-1 test vectors', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(base32Decode(secret).toString(), '12345678901234567890');
  // RFC 6238 appendix B (8-digit values; the last 6 digits are the 6-digit code)
  assert.equal(totp(secret, 59_000), '287082');
  assert.equal(totp(secret, 1111111109_000), '081804');
  assert.equal(totp(secret, 2000000000_000), '279037');
});

test('TOTP accepts the neighbouring 30-second step only', () => {
  const secret = newTotpSecret();
  const now = 1_700_000_000_000;
  assert.equal(verifyTotp(secret, totp(secret, now), now), true);
  assert.equal(verifyTotp(secret, totp(secret, now - 30_000), now), true);
  assert.equal(verifyTotp(secret, totp(secret, now - 90_000), now), false);
  assert.equal(verifyTotp(secret, '', now), false);
  assert.equal(verifyTotp(secret, 'abcdef', now), false);
});

test('session cookie is signed and expires', () => {
  const secret = 'x'.repeat(40);
  const token = createSession('owner@example.com', secret, 8);
  assert.equal(readSession(token, secret).sub, 'owner@example.com');
  assert.equal(readSession(token, 'y'.repeat(40)), null);
  assert.equal(readSession(`${token}x`, secret), null);
  assert.equal(readSession(token, secret, Date.now() + 9 * 3600_000), null);
  assert.equal(readSession(undefined, secret), null);
});

test('cookie parsing and the failed-login limiter', () => {
  assert.deepEqual(parseCookies('a=1; mg_owner=abc.def'), { a: '1', mg_owner: 'abc.def' });
  assert.deepEqual(parseCookies(undefined), {});
  const limiter = createLimiter({ max: 2, windowMs: 60_000 });
  limiter.fail('1.2.3.4');
  assert.equal(limiter.blocked('1.2.3.4'), false);
  limiter.fail('1.2.3.4');
  assert.equal(limiter.blocked('1.2.3.4'), true);
  assert.equal(limiter.blocked('5.6.7.8'), false);
  limiter.clear('1.2.3.4');
  assert.equal(limiter.blocked('1.2.3.4'), false);
});
