import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoBackend, DEMO_HOSPITAL_API, DEMO_MATRIMONY_API } from '../src/demo.js';
import { createConsoleClient } from '../src/console.js';
import { createPlanService } from '../src/plans.js';
import { loadConfig } from '../src/config.js';

function demoConfig() {
  const config = loadConfig({});
  config.products.hospital = { appUrl: '', apiUrl: DEMO_HOSPITAL_API, consoleKey: 'k'.repeat(40) };
  config.products.matrimony = { appUrl: '', apiUrl: DEMO_MATRIMONY_API, consoleKey: 'k'.repeat(40) };
  return config;
}

test('demo backend gives a full dashboard for both products', async () => {
  const client = createConsoleClient(demoConfig(), createDemoBackend());
  const out = await client.overview();
  assert.equal(out.products.hospital.ok, true);
  assert.equal(out.products.matrimony.ok, true);
  assert.equal(out.totals.customers, 16);
  assert.ok(out.totals.mrr > 0);
  assert.ok(out.renewals.length > 0);
  assert.ok(out.attention.length > 0);
  assert.ok(out.plan_distribution.length >= 5);
  assert.ok(out.recent_payments.length > 0);
  assert.equal(out.totals.suspended, 1);
});

test('demo actions change the data and are audited', async () => {
  const client = createConsoleClient(demoConfig(), createDemoBackend());
  const before = await client.overview();
  const target = before.attention.find((c) => c.product === 'matrimony');
  await client.action('matrimony', target.id, 'extend', { days: 30, reason: 'paid by bank transfer' });
  await client.action('hospital', before.customers.find((c) => c.product === 'hospital' && !c.suspended).id, 'suspend', { reason: 'demo' });
  const after = await client.overview();
  const extended = after.customers.find((c) => c.id === target.id);
  assert.equal(extended.subscription.access_state, 'ACTIVE');
  assert.equal(after.totals.suspended, 2);
  assert.equal(after.audit.filter((a) => a.reason === 'paid by bank transfer').length, 1);
  await assert.rejects(client.action('matrimony', target.id, 'reactivate', { reason: 'x' }), /already active/);
  await assert.rejects(client.action('matrimony', target.id, 'extend', { days: 400, reason: 'x' }), /1 to 365/);
});

test('demo backend serves the launch price lists', async () => {
  const plans = createPlanService(demoConfig(), createDemoBackend());
  const h = await plans.get('hospital');
  const m = await plans.get('matrimony');
  assert.equal(h.live, true);
  assert.deepEqual(h.plans.map((p) => p.price), [1499, 2999, 5999, 0]);
  assert.deepEqual(m.plans.map((p) => p.price), [999, 1999, 3999, 0]);
});
