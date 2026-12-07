import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { hashPassword, newTotpSecret, totp } from '../src/auth.js';

const quiet = { info() {}, warn() {}, error() {} };
const PASSWORD = 'a-long-test-password';
let server;
let base;
let totpSecret;
const upstream = []; // requests the portal made to the apps

function fakeApps(url, opts = {}) {
  upstream.push({ url, ...opts });
  const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (url.endsWith('/api/v1/platform/public/plans/')) {
    return json(200, [{ code: 'HOSPITAL_BASIC', name: 'Basic', price_amount: '2999.00', billing_cycle: 'MONTHLY', max_users: 50, max_branches: 1, max_beds: 100 }]);
  }
  if (url.endsWith('/api/v1/public/agency-plans')) return Promise.reject(new TypeError('fetch failed'));
  if (url.endsWith('/console/overview/')) {
    return json(200, { product: 'hospital', counts: { customers: 0 }, mrr: 0, collected_30d: 0, payments_failed_30d: 0, customers: [], recent_payments: [], audit: [] });
  }
  if (url.includes('/console/customers/')) return json(200, { ok: true });
  return json(404, { error: 'Not found' });
}

before(async () => {
  totpSecret = newTotpSecret();
  const config = loadConfig({
    OWNER_EMAIL: 'Owner@Example.com',
    OWNER_PASSWORD_HASH: await hashPassword(PASSWORD),
    OWNER_TOTP_SECRET: totpSecret,
    SESSION_SECRET: 's'.repeat(43),
    HOSPITAL_CONSOLE_KEY: 'h'.repeat(43),
  });
  const app = createApp(config, { fetchImpl: fakeApps, log: quiet });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const get = (path, headers = {}) => fetch(`${base}${path}`, { headers, redirect: 'manual' });
const form = (fields) => new URLSearchParams(fields).toString();
async function signIn(fields = {}) {
  return fetch(`${base}/owner/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: base },
    body: form({ email: 'owner@example.com', password: PASSWORD, code: totp(totpSecret), ...fields }),
  });
}

test('public pages render with security headers and live or fallback prices', async () => {
  for (const path of ['/', '/hospital', '/matrimony', '/pricing', '/contact', '/contact?product=hospital']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const html = await res.text();
    assert.ok(!/<script>/.test(html), `${path} has no inline script`);
  }
  const pricing = await (await get('/pricing')).text();
  assert.match(pricing, /Basic/); // hospital list came from the (fake) app
  assert.match(pricing, /2,999/);
  assert.match(pricing, /Starter/); // matrimony app unreachable: launch prices
  assert.match(pricing, /999/);
  // Limit rows are labelled by what they count
  assert.match(pricing, /<th scope="row">Beds<\/th><td>100 beds<\/td>/);
  assert.match(pricing, /<th scope="row">Members<\/th><td>500 member profiles<\/td>/);
  assert.equal((await get('/nope')).status, 404);
  assert.match(await (await get('/robots.txt')).text(), /Disallow: \/owner/);
  assert.match(await (await get('/sitemap.xml')).text(), /<loc>http:\/\/localhost:4000\/pricing<\/loc>/);
});

test('assets are served', async () => {
  for (const file of ['site.css', 'owner.css', 'owner.js', 'favicon.svg']) {
    assert.equal((await get(`/assets/${file}`)).status, 200, file);
  }
});

test('owner area needs sign-in', async () => {
  const page = await get('/owner');
  assert.equal(page.status, 303);
  assert.equal(page.headers.get('location'), '/owner/login');
  assert.equal((await get('/owner/api/overview')).status, 401);
  const login = await get('/owner/login');
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('cache-control'), 'no-store');
});

test('wrong code, wrong password and cross-site posts are refused', async () => {
  assert.equal((await signIn({ code: '000000' === totp(totpSecret) ? '111111' : '000000' })).status, 401);
  assert.equal((await signIn({ password: 'wrong-password-here' })).status, 401);
  const crossSite = await fetch(`${base}/owner/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' },
    body: form({ email: 'owner@example.com', password: PASSWORD, code: totp(totpSecret) }),
  });
  assert.equal(crossSite.status, 403);
});

test('signed-in owner sees the dashboard, data and can act', async () => {
  const res = await signIn();
  assert.equal(res.status, 303);
  const setCookie = res.headers.get('set-cookie');
  assert.match(setCookie, /mg_owner=.+; Path=\/owner; HttpOnly; SameSite=Strict/);
  const cookie = setCookie.split(';')[0];

  const dash = await get('/owner', { cookie });
  assert.equal(dash.status, 200);
  assert.match(await dash.text(), /Business overview/);

  const overview = await (await get('/owner/api/overview', { cookie })).json();
  assert.equal(overview.products.hospital.ok, true);
  assert.equal(overview.products.matrimony.ok, false); // no matrimony key configured in this test

  const act = (headers) => fetch(`${base}/owner/api/customers/hospital/abc-123/extend`, {
    method: 'POST', headers: { cookie, 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ days: 10, reason: 'test' }),
  });
  assert.equal((await act({ origin: 'https://evil.example' })).status, 403);
  const ok = await act({ origin: base });
  assert.equal(ok.status, 200);
  const sent = upstream.at(-1);
  assert.match(sent.url, /\/api\/v1\/platform\/console\/customers\/abc-123\/extend\/$/);
  assert.deepEqual(JSON.parse(sent.body), { reason: 'test', days: 10 });
  assert.equal((await fetch(`${base}/owner/api/customers/hospital/abc-123/destroy`, {
    method: 'POST', headers: { cookie, origin: base, 'content-type': 'application/json' }, body: '{}',
  })).status, 400);

  const out = await fetch(`${base}/owner/logout`, { method: 'POST', redirect: 'manual', headers: { cookie } });
  assert.match(out.headers.get('set-cookie'), /mg_owner=; .*Max-Age=0/);
});

test('owner area is switched off when owner settings are missing', async () => {
  const app = createApp(loadConfig({}), { fetchImpl: fakeApps, log: quiet });
  const srv = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const url = `http://127.0.0.1:${srv.address().port}`;
    const page = await fetch(`${url}/owner/login`);
    assert.equal(page.status, 503);
    assert.match(await page.text(), /not set up/);
    assert.equal((await fetch(`${url}/owner/api/overview`)).status, 401);
  } finally {
    srv.close();
  }
});
