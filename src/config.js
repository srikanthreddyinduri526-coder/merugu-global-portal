/** All settings come from environment variables (see .env.example). */
const trimSlash = (url) => String(url || '').replace(/\/+$/, '');

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  return {
    production,
    port: Number(env.PORT || 4000),
    siteUrl: trimSlash(env.SITE_URL || 'http://localhost:4000'),
    company: {
      brand: 'Merugu Global',
      tagline: 'Digitalize | Optimize | Grow',
      legalName: env.COMPANY_LEGAL_NAME || 'Merugu Digital Marketing and Life Science Pvt Ltd',
      email: env.CONTACT_EMAIL || 'kmerugu@meruguglobal.com',
      phone: env.CONTACT_PHONE || '+91-8919069257',
      website: env.COMPANY_WEBSITE || 'www.meruguglobal.com',
    },
    products: {
      hospital: {
        appUrl: trimSlash(env.HOSPITAL_APP_URL || 'http://localhost:5173'),
        apiUrl: trimSlash(env.HOSPITAL_API_URL || 'http://localhost:8000'),
        consoleKey: (env.HOSPITAL_CONSOLE_KEY || '').trim(),
      },
      matrimony: {
        appUrl: trimSlash(env.MATRIMONY_APP_URL || 'http://localhost:5174'),
        apiUrl: trimSlash(env.MATRIMONY_API_URL || 'http://localhost:3000'),
        consoleKey: (env.MATRIMONY_CONSOLE_KEY || '').trim(),
      },
    },
    owner: {
      email: (env.OWNER_EMAIL || '').trim().toLowerCase(),
      passwordHash: (env.OWNER_PASSWORD_HASH || '').trim(),
      totpSecret: (env.OWNER_TOTP_SECRET || '').trim(),
      sessionSecret: (env.SESSION_SECRET || '').trim(),
      sessionHours: Number(env.OWNER_SESSION_HOURS || 8),
    },
    planCacheSeconds: Number(env.PLAN_CACHE_SECONDS || 300),
  };
}

/** The owner area works only when every owner setting is present (never with defaults). */
export function ownerConfigured(config) {
  const o = config.owner;
  return Boolean(o.email && o.passwordHash.startsWith('scrypt$') && o.totpSecret.length >= 16 && o.sessionSecret.length >= 32);
}
