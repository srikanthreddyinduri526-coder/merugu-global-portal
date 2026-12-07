/**
 * Demo mode: an in-memory stand-in for both apps' owner console APIs and public plan lists, so the website
 * and the owner dashboard can be shown without databases or the two apps running.
 * All customers here are invented sample data. Suspend, reactivate and extend change the in-memory data
 * (and add audit entries) until the process restarts.
 */
import { LAUNCH_PLANS_RAW } from './products.js';

export const DEMO_HOSPITAL_API = 'http://hospital.demo.invalid';
export const DEMO_MATRIMONY_API = 'http://matrimony.demo.invalid';
export const DEMO_OWNER = { email: 'owner@demo.meruguglobal.local', password: 'MeruguDemo#2026' };

const DAY = 86400_000;
const GRACE_DAYS = 7;
const PRICES = {
  hospital: { Clinic: 1499, Basic: 2999, Professional: 5999 },
  matrimony: { Starter: 999, Professional: 1999, Business: 3999 },
};

// [name, code, city, plan, state, expiry (days from today), joined (days ago), auto-renew, suspended?]
const SAMPLES = {
  hospital: [
    ['Sri Sai Multispeciality Hospital', 'SSMH', 'Hyderabad', 'Professional', 'ACTIVE', 21, 210, true],
    ['Godavari Eye Care', 'GEC', 'Rajahmundry', 'Basic', 'ACTIVE', 9, 150, true],
    ['Lotus Children’s Clinic', 'LCC', 'Vijayawada', 'Clinic', 'ACTIVE', 26, 95, true],
    ['Sunrise Ortho Hospital', 'SOH', 'Visakhapatnam', 'Professional', 'ACTIVE', 4, 300, false],
    ['Annapurna Nursing Home', 'ANH', 'Warangal', 'Basic', 'PAST_DUE', -3, 120, true],
    ['Krishna Diagnostics and Clinic', 'KDC', 'Guntur', 'Clinic', 'TRIAL', 6, 8, false],
    ['Nellore Family Clinic', 'NFC', 'Nellore', 'Clinic', 'TRIAL', 12, 2, false],
    ['Deccan Heart Centre', 'DHC', 'Hyderabad', 'Basic', 'EXPIRED', -19, 260, false],
    ['Coastal Care Hospital', 'CCH', 'Kakinada', 'Basic', 'ACTIVE', 17, 180, true, true],
  ],
  matrimony: [
    ['Shubh Vivah Marriage Bureau', 'shubh-vivah', 'Hyderabad', 'Business', 'ACTIVE', 14, 240, true],
    ['Kalyanam Matrimony Services', 'kalyanam', 'Tirupati', 'Professional', 'ACTIVE', 3, 130, true],
    ['Saptapadi Alliances', 'saptapadi', 'Bengaluru', 'Professional', 'ACTIVE', 25, 70, true],
    ['Mangalya Marriage Consultants', 'mangalya', 'Vijayawada', 'Starter', 'ACTIVE', 11, 45, false],
    ['Sindhoor Matches', 'sindhoor', 'Chennai', 'Starter', 'PAST_DUE', -2, 160, true],
    ['Vedika Marriage Bureau', 'vedika', 'Karimnagar', 'Starter', 'TRIAL', 9, 5, false],
    ['Pellipandiri Bureau', 'pellipandiri', 'Khammam', 'Professional', 'EXPIRED', -40, 200, false],
  ],
};

const iso = (d) => d.toISOString().slice(0, 10);
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function makeCustomer(product, row, i, now) {
  const [name, code, city, plan, status, expiryIn, joinedAgo, autoRenew, suspended = false] = row;
  const slug = code.toLowerCase().replace(/[^a-z0-9]+/g, '');
  return {
    id: `${product === 'hospital' ? 'a1b2c3d4' : 'cl7demo'}-${String(i + 1).padStart(4, '0')}-${slug}`.slice(0, 48),
    name,
    code,
    email: `admin@${slug}.example`,
    phone: `+91-90000${String(10000 + i * 137).slice(-5)}`,
    city,
    created_at: new Date(now - joinedAgo * DAY).toISOString(),
    suspended,
    ...(product === 'matrimony' ? { house_account: false } : {}),
    _sub: { plan, status, expiry: new Date(now + expiryIn * DAY), autoRenew },
  };
}

/** The subscription block in the same shape the apps return. */
function subscriptionView(product, c, now) {
  const s = c._sub;
  const today = iso(new Date(now));
  const expiry = iso(s.expiry);
  let state = s.status;
  if (state === 'ACTIVE' && expiry < today) state = 'PAST_DUE';
  const graceEnd = iso(new Date(s.expiry.getTime() + GRACE_DAYS * DAY));
  if (state === 'PAST_DUE' && graceEnd < today) state = 'EXPIRED';
  const allowed = ['ACTIVE', 'TRIAL', 'PAST_DUE'].includes(state);
  const price = PRICES[product][s.plan];
  return {
    status: state,
    access_state: state,
    access_allowed: allowed,
    plan_code: s.plan.toUpperCase(),
    plan_name: s.plan,
    price,
    billing_cycle: 'MONTHLY',
    monthly_value: price,
    expiry_date: expiry,
    access_ends_on: state === 'PAST_DUE' ? graceEnd : allowed ? expiry : null,
    days_remaining: Math.max(0, Math.ceil((s.expiry.getTime() - now) / DAY)),
    auto_renew: s.autoRenew,
  };
}

function makePayments(product, customers, now) {
  const out = [];
  customers.forEach((c, i) => {
    const s = c._sub;
    if (s.status === 'TRIAL') return;
    const price = PRICES[product][s.plan];
    // Last month's renewal (30 days before the current expiry), when it falls in the past
    const paidAt = new Date(s.expiry.getTime() - 30 * DAY + (9 + i) * 3600_000);
    if (paidAt.getTime() < now) out.push({ customer_id: c.id, customer_name: c.name, amount: price, status: 'PAID', at: paidAt.toISOString() });
    if (s.status === 'PAST_DUE' && product === 'hospital') {
      out.push({ customer_id: c.id, customer_name: c.name, amount: price, status: 'FAILED', at: new Date(s.expiry.getTime() + 10 * 3600_000).toISOString() });
    }
  });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export function createDemoBackend({ now = () => Date.now() } = {}) {
  const t0 = now();
  const state = {};
  for (const product of ['hospital', 'matrimony']) {
    const customers = SAMPLES[product].map((row, i) => makeCustomer(product, row, i, t0));
    state[product] = { customers, payments: makePayments(product, customers, t0), audit: [] };
  }
  // One earlier owner action so the audit panel is not empty at the start
  const held = state.hospital.customers.find((c) => c.code === 'CCH');
  state.hospital.audit.push({
    at: new Date(t0 - 2 * DAY).toISOString(), action: 'TENANT_SUSPENDED', customer_id: held.id, customer_name: held.name,
    reason: 'Sample entry: cheque returned, account on hold', details: { old_status: 'ACTIVE', new_status: 'SUSPENDED' },
  });

  function overview(product) {
    const t = now();
    const { customers, payments, audit } = state[product];
    const views = customers.map((c) => {
      const { _sub, ...rest } = c;
      return { ...rest, subscription: subscriptionView(product, c, t) };
    });
    const live = views.filter((c) => !c.suspended);
    const count = (st) => live.filter((c) => c.subscription.access_state === st).length;
    const since = new Date(t - 30 * DAY).toISOString();
    const recent = payments.filter((p) => p.at >= since);
    return {
      product,
      as_of: new Date(t).toISOString(),
      currency: 'INR',
      counts: {
        customers: views.length, trial: count('TRIAL'), active: count('ACTIVE'), past_due: count('PAST_DUE'),
        expired: count('EXPIRED'), cancelled: 0, suspended: views.length - live.length, no_subscription: 0,
        pending_signups: product === 'hospital' ? 2 : 0,
      },
      mrr: live.filter((c) => ['ACTIVE', 'PAST_DUE'].includes(c.subscription.access_state))
        .reduce((sum, c) => sum + c.subscription.monthly_value, 0),
      collected_30d: recent.filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.amount, 0),
      payments_failed_30d: product === 'hospital' ? recent.filter((p) => p.status === 'FAILED').length : null,
      customers: views,
      recent_payments: payments.slice(0, 20),
      audit: [...audit].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30),
    };
  }

  function act(product, id, action, body) {
    const c = state[product].customers.find((x) => x.id === id);
    if (!c) return json(404, { error: 'Customer not found.' });
    const reason = String(body.reason || '').trim().slice(0, 500);
    const at = new Date(now()).toISOString();
    const log = (entry) => state[product].audit.push({ at, customer_id: c.id, customer_name: c.name, reason, ...entry });
    if (action === 'suspend' || action === 'reactivate') {
      const target = action === 'suspend';
      if (c.suspended === target) return json(409, { error: `Customer is already ${target ? 'suspended' : 'active'}.` });
      c.suspended = target;
      log({ action: target ? 'TENANT_SUSPENDED' : 'TENANT_REACTIVATED',
        details: { old_status: target ? 'ACTIVE' : 'SUSPENDED', new_status: target ? 'SUSPENDED' : 'ACTIVE' } });
      return json(200, { ok: true, customer: overview(product).customers.find((x) => x.id === id) });
    }
    const days = Number(body.days);
    if (!Number.isInteger(days) || days < 1 || days > 365) return json(400, { error: 'days must be a whole number from 1 to 365.' });
    if (c.suspended) return json(409, { error: 'Reactivate the customer before extending.' });
    const before = { status: subscriptionView(product, c, now()).status, expiry_date: iso(c._sub.expiry) };
    const from = Math.max(c._sub.expiry.getTime(), now());
    c._sub.expiry = new Date(from + days * DAY);
    if (c._sub.status !== 'TRIAL') c._sub.status = 'ACTIVE';
    log({ action: 'SUBSCRIPTION_EXTENDED', details: { days, before, after: { status: c._sub.status, expiry_date: iso(c._sub.expiry) } } });
    return json(200, { ok: true, customer: overview(product).customers.find((x) => x.id === id) });
  }

  /** A fetch() replacement: answers the portal's calls to both apps. */
  return async function demoFetch(url, opts = {}) {
    const u = new URL(url);
    const product = u.origin === DEMO_HOSPITAL_API ? 'hospital' : u.origin === DEMO_MATRIMONY_API ? 'matrimony' : null;
    if (!product) throw new TypeError(`demo mode: no route to ${u.origin}`);
    const path = u.pathname.replace(/\/+$/, '');
    const method = (opts.method || 'GET').toUpperCase();
    if (method === 'GET' && path === '/api/v1/platform/public/plans') return json(200, LAUNCH_PLANS_RAW.hospital);
    if (method === 'GET' && path === '/api/v1/public/agency-plans') {
      return json(200, { plans: LAUNCH_PLANS_RAW.matrimony, trialDays: 14, selfSignup: true });
    }
    if (method === 'GET' && path === '/api/v1/platform/console/overview') return json(200, overview(product));
    const m = path.match(/^\/api\/v1\/platform\/console\/customers\/([^/]+)\/(suspend|reactivate|extend)$/);
    if (method === 'POST' && m) return act(product, decodeURIComponent(m[1]), m[2], opts.body ? JSON.parse(opts.body) : {});
    return json(404, { error: 'Not found' });
  };
}
