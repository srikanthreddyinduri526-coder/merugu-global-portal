/**
 * Creates the owner's sign-in settings and the two console keys.
 *
 *   npm run owner:setup -- owner@example.com            (generates a strong password)
 *   OWNER_PASSWORD='...' npm run owner:setup -- owner@example.com
 *
 * Prints environment variables to set on the brand site (and the two OWNER_CONSOLE_KEY values for the apps),
 * plus an otpauth:// link to add to an authenticator app (Google Authenticator, Microsoft Authenticator, ...).
 * Nothing is written to disk. Keep the password and the authenticator secret private.
 */
import { randomBytes } from 'node:crypto';
import { hashPassword, newTotpSecret, totp } from '../src/auth.js';

const email = (process.argv[2] || '').trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Usage: npm run owner:setup -- you@example.com');
  process.exit(1);
}

const password = process.env.OWNER_PASSWORD || randomBytes(12).toString('base64url');
if (password.length < 12) {
  console.error('OWNER_PASSWORD must be at least 12 characters.');
  process.exit(1);
}
const totpSecret = newTotpSecret();
const key = () => randomBytes(32).toString('base64url');
const hospitalKey = key();
const matrimonyKey = key();
const issuer = encodeURIComponent('Merugu Global');
const otpauth = `otpauth://totp/${issuer}:${encodeURIComponent(email)}?secret=${totpSecret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;

console.log(`
=== Brand site (merugu-global-portal) environment ===
OWNER_EMAIL=${email}
OWNER_PASSWORD_HASH=${await hashPassword(password)}
OWNER_TOTP_SECRET=${totpSecret}
SESSION_SECRET=${key()}
HOSPITAL_CONSOLE_KEY=${hospitalKey}
MATRIMONY_CONSOLE_KEY=${matrimonyKey}

=== Hospital app backend ===
OWNER_CONSOLE_KEY=${hospitalKey}

=== Matrimonial app backend ===
OWNER_CONSOLE_KEY=${matrimonyKey}

=== Sign-in ===
Email:     ${email}
Password:  ${process.env.OWNER_PASSWORD ? '(the one you supplied)' : password}
Authenticator: add this secret in your authenticator app (or open the link on your phone):
  ${totpSecret}
  ${otpauth}
Current code (to check the app shows the same): ${totp(totpSecret)}
`);
