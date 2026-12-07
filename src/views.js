/** Server-rendered pages. Every dynamic value goes through h() (HTML escaping). */
import { PRODUCTS, formatRupees } from './products.js';

export const h = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const telHref = (phone) => `tel:${String(phone).replace(/[^\d+]/g, '')}`;

function header(config, active) {
  const link = (href, label, key) =>
    `<a href="${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return `
  <header class="site-header">
    <div class="wrap header-row">
      <a class="brand" href="/" aria-label="${h(config.company.brand)} home">
        <span class="brand-name">${h(config.company.brand)}</span>
        <span class="brand-tagline">${h(config.company.tagline)}</span>
      </a>
      <nav class="site-nav" aria-label="Main">
        ${link('/hospital', 'Hospital software', 'hospital')}
        ${link('/matrimony', 'Matrimonial software', 'matrimony')}
        ${link('/pricing', 'Pricing', 'pricing')}
        ${link('/contact', 'Contact', 'contact')}
      </nav>
    </div>
  </header>`;
}

function footer(config) {
  const c = config.company;
  return `
  <footer class="site-footer">
    <div class="wrap footer-row">
      <div>
        <p class="footer-brand">${h(c.brand)}</p>
        <p>${h(c.legalName)}</p>
      </div>
      <div>
        <p><a href="mailto:${h(c.email)}">${h(c.email)}</a></p>
        <p><a href="${h(telHref(c.phone))}">${h(c.phone)}</a></p>
        <p>${h(c.website)}</p>
      </div>
      <div>
        <p><a href="/hospital">Hospital software</a></p>
        <p><a href="/matrimony">Matrimonial software</a></p>
        <p><a href="/pricing">Pricing</a></p>
      </div>
    </div>
    <div class="wrap footer-legal">© ${new Date().getFullYear()} ${h(c.legalName)}</div>
  </footer>`;
}

export function layout(config, { title, description = '', active = '', body, bodyClass = '' }) {
  const fullTitle = title ? `${title} | ${config.company.brand}` : `${config.company.brand}: hospital and matrimonial management software`;
  return `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${h(fullTitle)}</title>
  <meta name="description" content="${h(description)}">
  <link rel="canonical" href="${h(config.siteUrl)}">
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/site.css">
</head>
<body class="${h(bodyClass)}">
  <a class="skip" href="#main">Skip to content</a>
  ${header(config, active)}
  <main id="main">${body}</main>
  ${footer(config)}
</body>
</html>`;
}

const priced = (plans) => plans.filter((p) => p.price > 0);
const fromPrice = (plans) => {
  const list = priced(plans);
  if (!list.length) return 'Priced on request';
  const cheapest = list.reduce((a, b) => (a.price <= b.price ? a : b));
  return `From ${formatRupees(cheapest.price)} a ${cheapest.per}`;
};

function signup(config, product, info) {
  const p = PRODUCTS[product];
  const selfSignupOff = product === 'matrimony' && info?.selfSignup === false;
  if (selfSignupOff || !config.products[product].appUrl) {
    return { href: `/contact?product=${product}`, label: 'Ask for an account' };
  }
  return { href: `${config.products[product].appUrl}${p.signupPath}`, label: p.signupLabel };
}

const trialDays = (product, info) => Number(info?.trialDays) || PRODUCTS[product].trialDays;

function door(config, product, info) {
  const p = PRODUCTS[product];
  const cta = signup(config, product, info);
  return `
    <section class="door door-${product}" aria-labelledby="door-${product}">
      <p class="door-audience">${h(p.audience)}</p>
      <h2 id="door-${product}">${h(p.name)}</h2>
      <p class="door-summary">${h(p.summary)}</p>
      <p class="door-price">${h(fromPrice(info.plans))}</p>
      <p class="door-trial">${trialDays(product, info)}-day free trial</p>
      <div class="door-actions">
        <a class="button button-${product}" href="${h(cta.href)}">${h(cta.label)}</a>
        <a class="button-quiet" href="${p.path}">See what’s included</a>
      </div>
    </section>`;
}

export function homePage(config, plans) {
  const body = `
  <section class="hero wrap">
    <h1>Software for the people who run hospitals and marriage bureaus.</h1>
    <p class="hero-lede">Two products, one company. Each customer gets their own secure workspace, pays online, and renews without paperwork.</p>
  </section>
  <div class="doors wrap">
    ${door(config, 'hospital', plans.hospital)}
    ${door(config, 'matrimony', plans.matrimony)}
  </div>

  <section class="wrap band" aria-labelledby="how">
    <h2 id="how">How you get started</h2>
    <ol class="steps">
      <li><strong>Choose your product and plan.</strong> Prices are listed per month, including GST.</li>
      <li><strong>Try it free for ${PRODUCTS.hospital.trialDays} days.</strong> Sign up online and set up your own workspace; no card needed.</li>
      <li><strong>Pay online when you’re ready.</strong> UPI AutoPay, card or e-mandate through Razorpay. Renewals and GST invoices happen automatically.</li>
    </ol>
  </section>

  <section class="wrap" aria-labelledby="every">
    <h2 id="every">Included with every plan</h2>
    <dl class="facts">
      <div><dt>Your data stays yours</dt><dd>Every hospital and every agency has its own workspace. No other customer can see your records.</dd></div>
      <div><dt>Secure by default</dt><dd>HTTPS everywhere, staff roles with limited access, and payment keys stored encrypted.</dd></div>
      <div><dt>Online billing</dt><dd>Upgrade, renew or change plans yourself. Each payment comes with a GST tax invoice.</dd></div>
      <div><dt>Support from the team that built it</dt><dd>Talk to us on <a href="${h(telHref(config.company.phone))}">${h(config.company.phone)}</a> or <a href="mailto:${h(config.company.email)}">${h(config.company.email)}</a>.</dd></div>
    </dl>
  </section>`;
  return layout(config, {
    body,
    description: 'Merugu Global builds hospital management (HMIS) and matrimonial management software for Indian hospitals, clinics and marriage bureaus.',
  });
}

// Row labels in the order products.js lists each plan's limits
const LIMIT_LABELS = { hospital: ['Staff', 'Branches', 'Beds'], matrimony: ['Staff', 'Members', 'Offices'] };

export function pricingTable(config, product, info) {
  const p = PRODUCTS[product];
  const plans = info.plans;
  const cta = signup(config, product, info);
  const rows = Math.max(...plans.map((x) => x.limits.length));
  return `
  <div class="table-scroll">
    <table class="pricing pricing-${product}">
      <caption>${h(p.name)} plans${info.live ? '' : ' (current launch prices)'}</caption>
      <thead>
        <tr><th scope="col"><span class="visually-hidden">Plan</span></th>${plans.map((x) => `<th scope="col">${h(x.name)}</th>`).join('')}</tr>
      </thead>
      <tbody>
        <tr class="price-row"><th scope="row">Price</th>${plans.map((x) => `<td>${x.price > 0
          ? `<span class="amount">${h(formatRupees(x.price))}</span> a ${h(x.per)}`
          : '<span class="amount">On request</span>'}</td>`).join('')}</tr>
        ${Array.from({ length: rows }, (_, i) => `<tr><th scope="row">${LIMIT_LABELS[product][i] || ''}</th>${plans
          .map((x) => `<td>${h(x.limits[i] || '')}</td>`).join('')}</tr>`).join('')}
        <tr><th scope="row">Best for</th>${plans.map((x) => `<td class="plan-desc">${h(x.description)}</td>`).join('')}</tr>
        <tr class="cta-row"><th scope="row"><span class="visually-hidden">Get started</span></th>${plans.map((x) => x.price > 0
          ? `<td><a class="button button-${product}" href="${h(cta.href)}">${h(cta.label)}</a></td>`
          : `<td><a class="button-quiet" href="/contact?product=${product}">Ask for a quote</a></td>`).join('')}</tr>
      </tbody>
    </table>
  </div>
  <p class="fine-print">Prices include GST. Every plan starts with a ${trialDays(product, info)}-day free trial; no card needed to try it.</p>`;
}

export function productPage(config, product, info) {
  const p = PRODUCTS[product];
  const cta = signup(config, product, info);
  const body = `
  <section class="product-hero product-hero-${product}">
    <div class="wrap">
      <p class="door-audience">${h(p.audience)}</p>
      <h1>${h(p.name)}</h1>
      <p class="hero-lede">${h(p.summary)}</p>
      <div class="door-actions">
        <a class="button button-${product}" href="${h(cta.href)}">${h(cta.label)}</a>
        <a class="button-quiet" href="/contact?product=${product}">Book a demo</a>
      </div>
    </div>
  </section>
  <section class="wrap" aria-labelledby="features">
    <h2 id="features">What it does</h2>
    <dl class="facts facts-${product}">
      ${p.features.map(([title, text]) => `<div><dt>${h(title)}</dt><dd>${h(text)}</dd></div>`).join('')}
    </dl>
  </section>
  <section class="wrap" aria-labelledby="plans">
    <h2 id="plans">Plans</h2>
    ${pricingTable(config, product, info)}
  </section>`;
  return layout(config, { title: p.name, description: `${p.name}: ${p.summary}`, active: product, body });
}

export function pricingPage(config, plans) {
  const body = `
  <section class="wrap page-intro">
    <h1>Pricing</h1>
    <p class="hero-lede">Monthly plans, including GST. Start with a free trial, then pay online; cancel auto-renewal any time from your billing page.</p>
  </section>
  <section class="wrap" aria-labelledby="hospital-plans">
    <h2 id="hospital-plans">${h(PRODUCTS.hospital.name)}</h2>
    ${pricingTable(config, 'hospital', plans.hospital)}
  </section>
  <section class="wrap" aria-labelledby="matrimony-plans">
    <h2 id="matrimony-plans">${h(PRODUCTS.matrimony.name)}</h2>
    ${pricingTable(config, 'matrimony', plans.matrimony)}
  </section>`;
  return layout(config, { title: 'Pricing', description: 'Prices for Merugu Global hospital and matrimonial software.', active: 'pricing', body });
}

export function contactPage(config, product) {
  const c = config.company;
  const about = PRODUCTS[product]?.name;
  const subject = encodeURIComponent(about ? `Demo request: ${about}` : 'Enquiry from the website');
  const body = `
  <section class="wrap page-intro">
    <h1>Talk to us</h1>
    <p class="hero-lede">${about ? `Tell us about your ${product === 'hospital' ? 'hospital or clinic' : 'agency'} and we’ll set up a demo of ${h(about)}.`
      : 'Questions about the software, a demo, or an Enterprise quote.'}</p>
    <dl class="contact-list">
      <div><dt>Email</dt><dd><a href="mailto:${h(c.email)}?subject=${subject}">${h(c.email)}</a></dd></div>
      <div><dt>Phone and WhatsApp</dt><dd><a href="${h(telHref(c.phone))}">${h(c.phone)}</a></dd></div>
      <div><dt>Company</dt><dd>${h(c.legalName)}</dd></div>
    </dl>
  </section>`;
  return layout(config, { title: 'Contact', description: `Contact ${c.brand}.`, active: 'contact', body });
}

export function notFoundPage(config) {
  return layout(config, {
    title: 'Page not found',
    body: `<section class="wrap page-intro"><h1>Page not found</h1><p class="hero-lede">That address doesn’t exist. Go to the <a href="/">home page</a> or see <a href="/pricing">pricing</a>.</p></section>`,
  });
}

// ---- Owner area -------------------------------------------------------------------------------------
export function ownerLayout(config, { title, body, signedIn = false }) {
  return `<!doctype html>
<html lang="en-IN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${h(title)} | ${h(config.company.brand)} owner</title>
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/site.css">
  <link rel="stylesheet" href="/assets/owner.css">
</head>
<body class="owner">
  <header class="site-header">
    <div class="wrap-wide header-row">
      <a class="brand" href="/owner"><span class="brand-name">${h(config.company.brand)}</span><span class="brand-tagline">Owner dashboard</span></a>
      ${signedIn ? `<form method="post" action="/owner/logout" class="logout"><button type="submit" class="button-quiet on-dark">Sign out</button></form>` : ''}
    </div>
  </header>
  <main id="main">${body}</main>
  ${signedIn ? '<script src="/assets/owner.js" defer></script>' : ''}
</body>
</html>`;
}

export function loginPage(config, { error = '', email = '', disabled = false } = {}) {
  const body = disabled
    ? `<section class="login"><h1>Owner sign-in is not set up</h1>
       <p>Set OWNER_EMAIL, OWNER_PASSWORD_HASH, OWNER_TOTP_SECRET and SESSION_SECRET (run <code>npm run owner:setup</code>), then restart.</p></section>`
    : `<section class="login">
      <h1>Sign in</h1>
      ${config.demo ? `<p class="notice">Demo: sign in with <strong>${h(config.demoLogin.email)}</strong> and password <strong>${h(config.demoLogin.password)}</strong>. The live site also asks for a code from an authenticator app.</p>` : ''}
      ${error ? `<p class="form-error" role="alert">${h(error)}</p>` : ''}
      <form method="post" action="/owner/login" autocomplete="on">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" autocomplete="username" required value="${h(email)}">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required>
        ${config.demo ? '' : `<label for="code">Code from your authenticator app</label>
        <input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" required>`}
        <button type="submit" class="button button-navy">Sign in</button>
      </form>
    </section>`;
  return ownerLayout(config, { title: 'Sign in', body });
}

export function dashboardPage(config) {
  const body = `
  <div class="wrap-wide dash" id="dashboard" data-hospital-app="${h(config.products.hospital.appUrl)}" data-matrimony-app="${h(config.products.matrimony.appUrl)}">
    <div class="dash-head">
      <h1>Business overview</h1>
      <p class="dash-updated" id="updated" aria-live="polite">Loading…</p>
      <button type="button" class="button-quiet" id="refresh">Refresh</button>
    </div>
    ${config.demo ? '<p class="notice">Demo data: these hospitals and agencies are invented. Suspend, reactivate and extend work and are kept until the demo restarts.</p>' : ''}
    <div id="product-errors"></div>
    <section aria-labelledby="kpi-title"><h2 id="kpi-title" class="visually-hidden">Key figures</h2><div class="kpis" id="kpis"></div></section>
    <div class="dash-grid">
      <section aria-labelledby="attention-title" class="panel">
        <h2 id="attention-title">Needs attention</h2>
        <p class="panel-note">Overdue or expired subscriptions.</p>
        <div id="attention"></div>
      </section>
      <section aria-labelledby="renewals-title" class="panel">
        <h2 id="renewals-title">Renewals and trial ends in the next 30 days</h2>
        <div id="renewals"></div>
      </section>
    </div>
    <section aria-labelledby="plans-title" class="panel">
      <h2 id="plans-title">Customers by plan</h2>
      <div id="plans"></div>
    </section>
    <section aria-labelledby="customers-title" class="panel">
      <div class="panel-head">
        <h2 id="customers-title">Customers</h2>
        <div class="filters">
          <label class="visually-hidden" for="f-search">Search customers</label>
          <input id="f-search" type="search" placeholder="Search name, code or email">
          <label class="visually-hidden" for="f-product">Product</label>
          <select id="f-product"><option value="">Both products</option><option value="hospital">Hospital</option><option value="matrimony">Matrimony</option></select>
          <label class="visually-hidden" for="f-state">Status</label>
          <select id="f-state"><option value="">Any status</option><option>TRIAL</option><option>ACTIVE</option><option>PAST_DUE</option><option>EXPIRED</option><option>SUSPENDED</option><option>NONE</option></select>
        </div>
      </div>
      <div id="customers"></div>
    </section>
    <div class="dash-grid">
      <section aria-labelledby="payments-title" class="panel"><h2 id="payments-title">Recent payments</h2><div id="payments"></div></section>
      <section aria-labelledby="audit-title" class="panel"><h2 id="audit-title">Your recent actions</h2><div id="audit"></div></section>
    </div>
  </div>

  <dialog id="action-dialog" aria-labelledby="action-title">
    <form method="dialog" id="action-form">
      <h2 id="action-title"></h2>
      <p id="action-text"></p>
      <div id="days-field" hidden>
        <label for="action-days">Days to add</label>
        <input id="action-days" type="number" min="1" max="365" value="30">
      </div>
      <label for="action-reason">Reason (kept in the audit history)</label>
      <input id="action-reason" maxlength="500" required>
      <p class="form-error" id="action-error" role="alert" hidden></p>
      <div class="dialog-actions">
        <button type="button" class="button-quiet" id="action-cancel">Cancel</button>
        <button type="submit" class="button button-navy" id="action-confirm"></button>
      </div>
    </form>
  </dialog>`;
  return ownerLayout(config, { title: 'Dashboard', body, signedIn: true });
}
