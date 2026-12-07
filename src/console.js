/**
 * Talks to each app's owner console API (X-Console-Key) and combines the results for the dashboard.
 * One product being unreachable never hides the other.
 */
export const PRODUCT_KEYS = ['hospital', 'matrimony'];
const ACTIONS = new Set(['suspend', 'reactivate', 'extend']);

const CONSOLE_PATHS = {
  hospital: { overview: '/api/v1/platform/console/overview/', action: (id, a) => `/api/v1/platform/console/customers/${id}/${a}/` },
  matrimony: { overview: '/api/v1/platform/console/overview', action: (id, a) => `/api/v1/platform/console/customers/${id}/${a}` },
};

export class ConsoleError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function createConsoleClient(config, fetchImpl = fetch) {
  async function call(product, method, path, body) {
    const { apiUrl, consoleKey } = config.products[product];
    if (!consoleKey) throw new ConsoleError(`${product}: console key not set (${product.toUpperCase()}_CONSOLE_KEY).`, 503);
    let res;
    try {
      res = await fetchImpl(`${apiUrl}${path}`, {
        method,
        headers: { 'x-console-key': consoleKey, 'content-type': 'application/json', accept: 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      throw new ConsoleError(`${product}: app not reachable (${err.name === 'TimeoutError' ? 'timed out' : err.message}).`, 502);
    }
    const data = await res.json().catch(() => ({}));
    const message = data.error || data.detail || (Array.isArray(data.message) ? data.message.join(', ') : data.message) || `HTTP ${res.status}`;
    // A wrong or missing key looks like "not found" (the apps hide the console API); a missing customer says so
    if (res.status === 404 && !/customer/i.test(String(message))) {
      throw new ConsoleError(`${product}: console API refused the key; check that the app's OWNER_CONSOLE_KEY matches.`, 502);
    }
    if (!res.ok) throw new ConsoleError(message, res.status >= 500 ? 502 : res.status);
    return data;
  }

  return {
    async overview() {
      const results = await Promise.allSettled(PRODUCT_KEYS.map((p) => call(p, 'GET', CONSOLE_PATHS[p].overview)));
      const products = {};
      PRODUCT_KEYS.forEach((p, i) => {
        products[p] = results[i].status === 'fulfilled' ? { ok: true, ...results[i].value } : { ok: false, error: results[i].reason.message };
      });
      return combine(products);
    },
    async action(product, customerId, action, body = {}) {
      if (!PRODUCT_KEYS.includes(product)) throw new ConsoleError('Unknown product.', 400);
      if (!ACTIONS.has(action)) throw new ConsoleError('Unknown action.', 400);
      if (!/^[A-Za-z0-9-]{1,64}$/.test(customerId)) throw new ConsoleError('Invalid customer id.', 400);
      const payload = { reason: String(body.reason || '').slice(0, 500) };
      if (action === 'extend') payload.days = Number(body.days);
      return call(product, 'POST', CONSOLE_PATHS[product].action(customerId, action), payload);
    },
  };
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Totals across products, renewals due, customers needing attention and plan distribution. */
export function combine(products, today = new Date()) {
  const ok = PRODUCT_KEYS.filter((p) => products[p].ok);
  const sum = (fn) => round2(ok.reduce((t, p) => t + (fn(products[p]) || 0), 0));
  const customers = ok.flatMap((p) => (products[p].customers || []).map((c) => ({ ...c, product: p })));
  const in30 = new Date(today.getTime() + 30 * 86400_000).toISOString().slice(0, 10);
  const todayIso = today.toISOString().slice(0, 10);

  const renewals = customers
    .filter((c) => !c.suspended && c.subscription && ['ACTIVE', 'TRIAL'].includes(c.subscription.access_state)
      && c.subscription.expiry_date && c.subscription.expiry_date >= todayIso && c.subscription.expiry_date <= in30)
    .sort((a, b) => a.subscription.expiry_date.localeCompare(b.subscription.expiry_date));
  const attention = customers
    .filter((c) => c.subscription && ['PAST_DUE', 'EXPIRED'].includes(c.subscription.access_state) && !c.suspended)
    .sort((a, b) => (a.subscription.access_ends_on || '').localeCompare(b.subscription.access_ends_on || ''));

  const plans = {};
  for (const c of customers) {
    if (!c.subscription || c.suspended || !c.subscription.access_allowed) continue;
    const key = `${c.product}|${c.subscription.plan_name}`;
    plans[key] = plans[key] || { product: c.product, plan: c.subscription.plan_name, customers: 0, mrr: 0 };
    plans[key].customers += 1;
    if (['ACTIVE', 'PAST_DUE'].includes(c.subscription.status)) plans[key].mrr = round2(plans[key].mrr + c.subscription.monthly_value);
  }

  const failedKnown = ok.filter((p) => products[p].payments_failed_30d !== null && products[p].payments_failed_30d !== undefined);
  return {
    as_of: today.toISOString(),
    products: Object.fromEntries(PRODUCT_KEYS.map((p) => [p, products[p].ok
      ? { ok: true, counts: products[p].counts, mrr: products[p].mrr, collected_30d: products[p].collected_30d, payments_failed_30d: products[p].payments_failed_30d }
      : { ok: false, error: products[p].error }])),
    totals: {
      customers: sum((d) => d.counts?.customers),
      active: sum((d) => d.counts?.active),
      trial: sum((d) => d.counts?.trial),
      past_due: sum((d) => d.counts?.past_due),
      expired: sum((d) => d.counts?.expired),
      suspended: sum((d) => d.counts?.suspended),
      pending_signups: sum((d) => d.counts?.pending_signups),
      mrr: sum((d) => d.mrr),
      collected_30d: sum((d) => d.collected_30d),
      payments_failed_30d: failedKnown.length ? sum((d) => d.payments_failed_30d) : null,
    },
    renewals,
    attention,
    plan_distribution: Object.values(plans).sort((a, b) => a.product.localeCompare(b.product) || b.customers - a.customers || b.mrr - a.mrr || a.plan.localeCompare(b.plan)),
    customers,
    recent_payments: ok.flatMap((p) => (products[p].recent_payments || []).map((x) => ({ ...x, product: p })))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 25),
    audit: ok.flatMap((p) => (products[p].audit || []).map((x) => ({ ...x, product: p })))
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40),
  };
}
