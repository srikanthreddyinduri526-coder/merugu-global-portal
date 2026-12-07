/**
 * Runs the brand website and owner dashboard with invented sample customers (no databases, no apps needed).
 *   npm run demo            then open http://localhost:4000 and http://localhost:4000/owner
 * Sign-in details are shown on the sign-in page. Never use demo mode for the real site.
 * Optional: HOSPITAL_APP_URL / MATRIMONY_APP_URL make the sign-up buttons open running apps;
 * without them the buttons go to the contact page.
 */
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { createApp } from '../src/app.js';
import { hashPassword, newTotpSecret } from '../src/auth.js';
import { createDemoBackend, DEMO_HOSPITAL_API, DEMO_MATRIMONY_API, DEMO_OWNER } from '../src/demo.js';

if (process.env.NODE_ENV === 'production') {
  console.error('Demo mode is for local demonstrations only and will not run with NODE_ENV=production.');
  process.exit(1);
}

const base = loadConfig(process.env);
const config = {
  ...base,
  demo: true,
  demoLogin: DEMO_OWNER,
  planCacheSeconds: 3600,
  products: {
    hospital: { appUrl: process.env.HOSPITAL_APP_URL || '', apiUrl: DEMO_HOSPITAL_API, consoleKey: 'demo-hospital-console-key-not-secret-000' },
    matrimony: { appUrl: process.env.MATRIMONY_APP_URL || '', apiUrl: DEMO_MATRIMONY_API, consoleKey: 'demo-matrimony-console-key-not-secret-00' },
  },
  owner: {
    ...base.owner,
    email: DEMO_OWNER.email,
    passwordHash: await hashPassword(DEMO_OWNER.password),
    totpSecret: newTotpSecret(),
    sessionSecret: randomBytes(32).toString('base64url'),
  },
};

const app = createApp(config, { fetchImpl: createDemoBackend() });
app.listen(config.port, () => {
  console.log(`
Merugu Global demo is running (sample data only)
  Website:          http://localhost:${config.port}
  Owner dashboard:  http://localhost:${config.port}/owner
  Sign in with:     ${DEMO_OWNER.email}  /  ${DEMO_OWNER.password}
Press Ctrl+C to stop.`);
});
