import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ownerConfigured } from './config.js';
import { createPlanService } from './plans.js';
import { createConsoleClient, ConsoleError } from './console.js';
import {
  SESSION_COOKIE, createLimiter, createSession, parseCookies, readSession, verifyPassword, verifyTotp,
} from './auth.js';
import {
  contactPage, dashboardPage, homePage, loginPage, notFoundPage, pricingPage, productPage,
} from './views.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

export function createApp(config, { fetchImpl = fetch, log = console } = {}) {
  const app = express();
  const plans = createPlanService(config, fetchImpl);
  const consoleClient = createConsoleClient(config, fetchImpl);
  const limiter = createLimiter();
  const ownerReady = ownerConfigured(config);

  app.disable('x-powered-by');
  if (config.production) app.set('trust proxy', 1); // Render's proxy sets X-Forwarded-For / -Proto

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; "
        + "form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (config.production) {
      res.set('Strict-Transport-Security', 'max-age=31536000');
      if (req.protocol !== 'https' && req.path !== '/healthz') {
        return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
      }
    }
    next();
  });

  app.use('/assets', express.static(path.join(ROOT, 'public'), { maxAge: config.production ? '1h' : 0 }));
  app.get('/healthz', (req, res) => res.json({ ok: true }));

  const allPlans = async () => {
    const [hospital, matrimony] = await Promise.all([plans.get('hospital'), plans.get('matrimony')]);
    return { hospital, matrimony };
  };
  const page = (fn) => async (req, res, next) => {
    try {
      res.type('html').send(await fn(req, res));
    } catch (err) {
      next(err);
    }
  };

  // ---- Public website ---------------------------------------------------------------------------------
  app.get('/', page(async () => homePage(config, await allPlans())));
  app.get('/hospital', page(async () => productPage(config, 'hospital', await plans.get('hospital'))));
  app.get('/matrimony', page(async () => productPage(config, 'matrimony', await plans.get('matrimony'))));
  app.get('/pricing', page(async () => pricingPage(config, await allPlans())));
  app.get('/contact', page(async (req) => contactPage(config, String(req.query.product || ''))));
  app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nDisallow: /owner\nSitemap: ${config.siteUrl}/sitemap.xml\n`));
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/hospital', '/matrimony', '/pricing', '/contact']
      .map((p) => `<url><loc>${config.siteUrl}${p}</loc></url>`).join('')}</urlset>`));

  // ---- Owner area -------------------------------------------------------------------------------------
  const owner = express.Router();
  owner.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('X-Robots-Tag', 'noindex, nofollow');
    next();
  });

  const sessionOf = (req) => (ownerReady ? readSession(parseCookies(req.headers.cookie)[SESSION_COOKIE], config.owner.sessionSecret) : null);
  const cookie = (value, maxAgeSeconds) => [
    `${SESSION_COOKIE}=${value}`, 'Path=/owner', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`,
    ...(config.production ? ['Secure'] : []),
  ].join('; ');
  /** Form posts and API calls must come from this site (SameSite=Strict cookie plus an Origin check). */
  const sameOrigin = (req) => {
    const origin = req.get('origin') || req.get('referer');
    if (!origin) return false;
    try {
      return new URL(origin).host === req.get('host');
    } catch {
      return false;
    }
  };
  const requireOwner = (api) => (req, res, next) => {
    const session = sessionOf(req);
    if (session) {
      req.owner = session;
      return next();
    }
    return api ? res.status(401).json({ error: 'Sign in again.' }) : res.redirect(303, '/owner/login');
  };

  owner.get('/login', (req, res) => {
    if (sessionOf(req)) return res.redirect(303, '/owner');
    res.status(ownerReady ? 200 : 503).type('html').send(loginPage(config, { disabled: !ownerReady }));
  });

  owner.post('/login', express.urlencoded({ extended: false, limit: '10kb' }), async (req, res) => {
    if (!ownerReady) return res.status(503).type('html').send(loginPage(config, { disabled: true }));
    const email = String(req.body.email || '').trim().toLowerCase();
    const fail = (status, error) => res.status(status).type('html').send(loginPage(config, { error, email }));
    if (!sameOrigin(req)) return fail(403, 'Sign in from this site’s sign-in page.');
    if (limiter.blocked(req.ip)) return fail(429, 'Too many failed attempts. Try again in 15 minutes.');

    const passwordOk = await verifyPassword(req.body.password, config.owner.passwordHash);
    // Demo mode (npm run demo, never in production) signs in without the authenticator code
    const codeOk = (config.demo && !config.production) || verifyTotp(config.owner.totpSecret, req.body.code);
    const ok = email === config.owner.email && passwordOk && codeOk;
    if (!ok) {
      limiter.fail(req.ip);
      log.warn(`[owner] failed sign-in from ${req.ip}`);
      return fail(401, 'Email, password or code is incorrect.');
    }
    limiter.clear(req.ip);
    log.info(`[owner] signed in from ${req.ip}`);
    res.set('Set-Cookie', cookie(createSession(email, config.owner.sessionSecret, config.owner.sessionHours), config.owner.sessionHours * 3600));
    res.redirect(303, '/owner');
  });

  owner.post('/logout', (req, res) => {
    res.set('Set-Cookie', cookie('', 0));
    res.redirect(303, '/owner/login');
  });

  owner.get('/', requireOwner(false), (req, res) => res.type('html').send(dashboardPage(config)));

  owner.get('/api/overview', requireOwner(true), async (req, res) => {
    res.json(await consoleClient.overview());
  });

  owner.post('/api/customers/:product/:id/:action', requireOwner(true), express.json({ limit: '10kb' }), async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'Request must come from the dashboard.' });
    const { product, id, action } = req.params;
    try {
      const result = await consoleClient.action(product, id, action, req.body || {});
      log.info(`[owner] ${action} ${product}/${id} by ${req.owner.sub}${req.body?.days ? ` (${Number(req.body.days)} days)` : ''}: ${String(req.body?.reason || '').slice(0, 200)}`);
      res.json(result);
    } catch (err) {
      const status = err instanceof ConsoleError ? err.status : 502;
      res.status(status).json({ error: err.message });
    }
  });

  app.use('/owner', owner);

  app.use((req, res) => res.status(404).type('html').send(notFoundPage(config)));
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    log.error('[portal] error:', err);
    if (req.path.startsWith('/owner/api')) return res.status(500).json({ error: 'Something went wrong. Try again.' });
    res.status(500).type('html').send(notFoundPage(config).replace('Page not found', 'Something went wrong'));
  });
  return app;
}
