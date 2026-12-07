import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combine, createConsoleClient } from '../src/console.js';
import { loadConfig } from '../src/config.js';

const TODAY = new Date('2026-12-07T06:00:00Z');
const sub = (over) => ({
  status: 'ACTIVE', access_state: 'ACTIVE', access_allowed: true, plan_code: 'P', plan_name: 'Professional',
  price: 5999, billing_cycle: 'MONTHLY', monthly_value: 5999, expiry_date: '2027-01-30', access_ends_on: '2027-01-30',
  days_remaining: 54, auto_renew: true, ...over,
});

function hospitalOverview() {
  return {
    product: 'hospital', counts: { customers: 3, active: 1, trial: 1, past_due: 1, expired: 0, suspended: 0, pending_signups: 2 },
    mrr: 5999, collected_30d: 5999, payments_failed_30d: 1,
    customers: [
      { id: 'h1', name: 'City Care', suspended: false, subscription: sub() },
      { id: 'h2', name: 'Green Clinic', suspended: false, subscription: sub({ status: 'TRIAL', access_state: 'TRIAL', plan_name: 'Clinic', monthly_value: 0, expiry_date: '2026-12-15' }) },
      { id: 'h3', name: 'Lake Hospital', suspended: false, subscription: sub({ status: 'PAST_DUE', access_state: 'PAST_DUE', plan_name: 'Basic', monthly_value: 2999, expiry_date: '2026-12-01', access_ends_on: '2026-12-08' }) },
    ],
    recent_payments: [{ customer_id: 'h1', customer_name: 'City Care', amount: 5999, status: 'PAID', at: '2026-12-01T10:00:00Z' }],
    audit: [{ at: '2026-12-05T10:00:00Z', action: 'SUBSCRIPTION_EXTENDED', customer_id: 'h3', customer_name: 'Lake Hospital', reason: 'bank delay' }],
  };
}
function matrimonyOverview() {
  return {
    product: 'matrimony', counts: { customers: 2, active: 1, trial: 0, past_due: 0, expired: 1, suspended: 1, pending_signups: 0 },
    mrr: 1999, collected_30d: 1999, payments_failed_30d: null,
    customers: [
      { id: 'm1', name: 'Shubh Vivah', suspended: false, subscription: sub({ plan_name: 'Professional', price: 1999, monthly_value: 1999, expiry_date: '2026-12-20' }) },
      { id: 'm2', name: 'Old Bureau', suspended: true, subscription: sub({ status: 'EXPIRED', access_state: 'EXPIRED', access_allowed: false, plan_name: 'Starter' }) },
    ],
    recent_payments: [{ customer_id: 'm1', customer_name: 'Shubh Vivah', amount: 1999, status: 'PAID', at: '2026-12-03T10:00:00Z' }],
    audit: [],
  };
}

test('combine adds up both products and picks out renewals and problems', () => {
  const out = combine({ hospital: { ok: true, ...hospitalOverview() }, matrimony: { ok: true, ...matrimonyOverview() } }, TODAY);
  assert.equal(out.totals.customers, 5);
  assert.equal(out.totals.mrr, 7998);
  assert.equal(out.totals.collected_30d, 7998);
  assert.equal(out.totals.payments_failed_30d, 1);
  assert.equal(out.totals.pending_signups, 2);
  assert.deepEqual(out.renewals.map((c) => c.id), ['h2', 'm1']); // within 30 days, ACTIVE or TRIAL, soonest first
  assert.deepEqual(out.attention.map((c) => c.id), ['h3']); // the suspended expired one is not "attention"
  assert.deepEqual(out.plan_distribution.map((p) => `${p.product}:${p.plan}:${p.customers}:${p.mrr}`),
    ['hospital:Professional:1:5999', 'hospital:Basic:1:2999', 'hospital:Clinic:1:0', 'matrimony:Professional:1:1999']);
  assert.equal(out.customers.length, 5);
  assert.equal(out.customers.find((c) => c.id === 'm1').product, 'matrimony');
  assert.deepEqual(out.recent_payments.map((p) => p.customer_id), ['m1', 'h1']);
  assert.equal(out.audit[0].product, 'hospital');
});

test('combine keeps going when one product is down', () => {
  const out = combine({ hospital: { ok: false, error: 'hospital: app not reachable' }, matrimony: { ok: true, ...matrimonyOverview() } }, TODAY);
  assert.equal(out.products.hospital.ok, false);
  assert.equal(out.totals.customers, 2);
  assert.equal(out.totals.mrr, 1999);
  assert.equal(out.totals.payments_failed_30d, null); // matrimony does not record failed payments
});

function fakeFetch(routes, calls = []) {
  return async (url, opts = {}) => {
    calls.push({ url, ...opts });
    const handler = routes[`${opts.method || 'GET'} ${url}`];
    if (!handler) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    const [status, body] = handler(opts);
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
}

test('console client sends the key, reports a wrong key clearly and validates actions', async () => {
  const config = loadConfig({ HOSPITAL_CONSOLE_KEY: 'h'.repeat(40), MATRIMONY_CONSOLE_KEY: 'm'.repeat(40) });
  const calls = [];
  const client = createConsoleClient(config, fakeFetch({
    'GET http://localhost:8000/api/v1/platform/console/overview/': () => [200, hospitalOverview()],
    'POST http://localhost:3000/api/v1/platform/console/customers/m1/extend': (o) => [200, { ok: true, sent: JSON.parse(o.body) }],
  }, calls));

  const out = await client.overview();
  assert.equal(out.products.hospital.ok, true);
  assert.equal(out.products.matrimony.ok, false);
  assert.match(out.products.matrimony.error, /OWNER_CONSOLE_KEY matches/);
  assert.equal(calls[0].headers['x-console-key'], 'h'.repeat(40));

  const res = await client.action('matrimony', 'm1', 'extend', { days: '15', reason: 'goodwill', extra: 'dropped' });
  assert.deepEqual(res.sent, { reason: 'goodwill', days: 15 });
  await assert.rejects(client.action('matrimony', 'm1', 'delete', {}), /Unknown action/);
  await assert.rejects(client.action('other', 'm1', 'suspend', {}), /Unknown product/);
  await assert.rejects(client.action('hospital', '../x', 'suspend', {}), /Invalid customer id/);
});

test('console client without a key does not call the app', async () => {
  const calls = [];
  const client = createConsoleClient(loadConfig({}), fakeFetch({}, calls));
  const out = await client.overview();
  assert.equal(calls.length, 0);
  assert.match(out.products.hospital.error, /HOSPITAL_CONSOLE_KEY/);
});
