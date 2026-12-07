/**
 * Live plan lists from each app's public API, cached for a few minutes. If an app cannot be reached the
 * last good list is kept; before the first success the launch price list (FALLBACK_PLANS) is shown.
 */
import { FALLBACK_PLANS, normalizeHospitalPlan, normalizeMatrimonyPlan } from './products.js';

const SOURCES = {
  hospital: {
    path: '/api/v1/platform/public/plans/',
    read: (body) => ({ plans: (Array.isArray(body) ? body : body?.results || []).map(normalizeHospitalPlan) }),
  },
  matrimony: {
    path: '/api/v1/public/agency-plans',
    read: (body) => ({
      plans: (body?.plans || []).map(normalizeMatrimonyPlan),
      trialDays: body?.trialDays,
      selfSignup: body?.selfSignup,
    }),
  },
};

export function createPlanService(config, fetchImpl = fetch) {
  const cache = {};

  async function load(product) {
    const source = SOURCES[product];
    const res = await fetchImpl(`${config.products[product].apiUrl}${source.path}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = source.read(await res.json());
    if (!data.plans.length) throw new Error('no public plans');
    return data;
  }

  return {
    /** { plans, live, trialDays?, selfSignup? } */
    async get(product) {
      const entry = cache[product];
      const fresh = entry && Date.now() - entry.at < config.planCacheSeconds * 1000;
      if (fresh) return entry.value;
      try {
        const value = { ...(await load(product)), live: true };
        cache[product] = { at: Date.now(), value };
        return value;
      } catch (err) {
        console.warn(`[plans] ${product}: ${err.message}; showing ${entry ? 'last known' : 'launch'} prices`);
        const value = entry ? entry.value : { plans: FALLBACK_PLANS[product], live: false };
        cache[product] = { at: Date.now() - (config.planCacheSeconds - 30) * 1000, value }; // retry in 30 s
        return value;
      }
    },
  };
}
