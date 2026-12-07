// Owner dashboard. Loads /owner/api/overview and renders it; suspend, reactivate and extend go through a
// confirmation dialog that asks for a reason (kept in the app's audit history).
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const root = $('dashboard');
  if (!root) return;

  const PRODUCT_NAMES = { hospital: 'Hospital', matrimony: 'Matrimony' };
  const STATE_LABELS = {
    TRIAL: 'Trial', ACTIVE: 'Active', PAST_DUE: 'Payment overdue', EXPIRED: 'Expired',
    SUSPENDED: 'Suspended', CANCELLED: 'Cancelled', NONE: 'No plan',
  };
  const ACTION_LABELS = {
    TENANT_SUSPENDED: 'Suspended', TENANT_REACTIVATED: 'Reactivated', SUBSCRIPTION_EXTENDED: 'Extended',
  };
  const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const timeFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  let data = null;
  let pending = null; // { product, id, action, name }

  // ---- tiny DOM helpers (no innerHTML with data) ----------------------------------------------------
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'style') Object.assign(node.style, v); // CSSOM, allowed by the CSP (style attributes are not)
      else if (k === 'text') node.textContent = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) node.append(c.nodeType ? c : String(c));
    return node;
  }
  const fill = (target, ...nodes) => target.replaceChildren(...nodes.flat().filter(Boolean));
  const empty = (text) => el('p', { class: 'empty', text });
  const chip = (product) => el('span', { class: `chip chip-${product}`, text: PRODUCT_NAMES[product] || product });
  const money = (n) => (n === null || n === undefined ? 'n/a' : rupees.format(n));
  const day = (iso) => (iso ? dateFmt.format(new Date(`${iso.slice(0, 10)}T00:00:00`)) : '');
  const when = (iso) => (iso ? timeFmt.format(new Date(iso)) : '');

  function stateOf(c) {
    if (c.suspended) return 'SUSPENDED';
    if (!c.subscription) return 'NONE';
    return c.subscription.access_state || c.subscription.status || 'NONE';
  }
  const stateNode = (s) => el('span', { class: `state state-${s}`, text: STATE_LABELS[s] || s });

  function table(headers, rows) {
    return el('div', { class: 'table-wrap' }, el('table', { class: 'data' },
      el('thead', {}, el('tr', {}, headers.map((h) => el('th', { scope: 'col', class: h.num ? 'num' : null, text: h.label || h })))),
      el('tbody', {}, rows)));
  }

  // ---- sections ---------------------------------------------------------------------------------------
  function renderErrors() {
    const notes = Object.entries(data.products)
      .filter(([, p]) => !p.ok)
      .map(([key, p]) => el('p', { class: 'notice notice-error', role: 'status' },
        el('strong', { text: `${PRODUCT_NAMES[key]}: ` }), p.error || 'not available', '. Figures below leave this product out.'));
    fill($('product-errors'), notes);
  }

  function kpi(label, value, split) {
    return el('div', { class: 'kpi' },
      el('div', { class: 'kpi-value', text: value }),
      el('div', { class: 'kpi-label', text: label }),
      split ? el('div', { class: 'kpi-split' }, split) : null);
  }
  function perProduct(field, format = (v) => v) {
    return Object.entries(data.products).filter(([, p]) => p.ok).map(([key, p]) => {
      const v = field === 'mrr' || field === 'collected_30d' || field === 'payments_failed_30d' ? p[field] : p.counts?.[field];
      return el('span', {}, chip(key), ' ', v === null || v === undefined ? 'n/a' : format(v));
    });
  }
  function renderKpis() {
    const t = data.totals;
    fill($('kpis'),
      kpi('Monthly recurring revenue', money(t.mrr), perProduct('mrr', money)),
      kpi('Customers', t.customers, perProduct('customers')),
      kpi('Active (paying)', t.active, perProduct('active')),
      kpi('On free trial', t.trial, perProduct('trial')),
      kpi('Payment overdue', t.past_due, perProduct('past_due')),
      kpi('Expired', t.expired, perProduct('expired')),
      kpi('Suspended', t.suspended, perProduct('suspended')),
      kpi('Collected, last 30 days', money(t.collected_30d), perProduct('collected_30d', money)),
      kpi('Failed payments, last 30 days', t.payments_failed_30d === null ? 'n/a' : t.payments_failed_30d,
        perProduct('payments_failed_30d')),
      t.pending_signups ? kpi('Sign-ups awaiting approval', t.pending_signups) : null);
  }

  function customerCell(c) {
    return el('td', {}, el('div', {}, chip(c.product), ' ', el('strong', { text: c.name })),
      el('div', { class: 'sub', text: [c.code, c.email].filter(Boolean).join(', ') }));
  }

  function renderAttention() {
    if (!data.attention.length) return fill($('attention'), empty('No overdue or expired subscriptions.'));
    fill($('attention'), table(['Customer', 'Status', 'Plan', 'Access ends', ''], data.attention.map((c) => el('tr', {},
      customerCell(c),
      el('td', {}, stateNode(stateOf(c))),
      el('td', { text: c.subscription.plan_name }),
      el('td', { class: 'nowrap', text: c.subscription.access_ends_on ? day(c.subscription.access_ends_on) : 'Ended' }),
      el('td', { class: 'actions' }, actionButtons(c, ['extend']))))));
  }

  function renderRenewals() {
    if (!data.renewals.length) return fill($('renewals'), empty('Nothing renews or ends in the next 30 days.'));
    fill($('renewals'), table(['Customer', 'Plan', 'Date', { label: 'Days', num: true }, 'Auto-renew'], data.renewals.map((c) => el('tr', {},
      customerCell(c),
      el('td', {}, c.subscription.plan_name, ' ', el('span', { class: 'sub', text: c.subscription.access_state === 'TRIAL' ? '(trial ends)' : '' })),
      el('td', { class: 'nowrap', text: day(c.subscription.expiry_date) }),
      el('td', { class: 'num', text: c.subscription.days_remaining ?? '' }),
      el('td', { text: c.subscription.auto_renew ? 'On' : 'Off' })))));
  }

  function renderPlans() {
    const rows = data.plan_distribution;
    if (!rows.length) return fill($('plans'), empty('No customers with access yet.'));
    const max = Math.max(...rows.map((r) => r.customers));
    fill($('plans'), table(['Plan', { label: 'Customers', num: true }, '', { label: 'Monthly revenue', num: true }], rows.map((r) => el('tr', {},
      el('td', {}, chip(r.product), ' ', r.plan),
      el('td', { class: 'num', text: r.customers }),
      el('td', { style: { width: '40%' } }, el('div', { class: `bar bar-${r.product}`, role: 'presentation' },
        el('span', { style: { width: `${Math.round((r.customers / max) * 100)}%` } }))),
      el('td', { class: 'num', text: money(r.mrr) })))));
  }

  function actionButtons(c, only) {
    const sub = c.subscription;
    const can = {
      extend: !!sub && !c.suspended && !['CANCELLED', 'SUSPENDED'].includes(sub.status),
      suspend: !c.suspended && !c.house_account,
      reactivate: !!c.suspended,
    };
    const labels = { extend: 'Extend', suspend: 'Suspend', reactivate: 'Reactivate' };
    return (only || ['extend', 'suspend', 'reactivate']).filter((a) => can[a]).map((a) => el('button', {
      type: 'button', class: a === 'suspend' ? 'danger' : null, text: labels[a],
      'aria-label': `${labels[a]} ${c.name}`,
      onclick: () => openDialog(c, a),
    }));
  }

  function renderCustomers() {
    const q = $('f-search').value.trim().toLowerCase();
    const product = $('f-product').value;
    const state = $('f-state').value;
    const list = data.customers.filter((c) => (!product || c.product === product)
      && (!state || stateOf(c) === state)
      && (!q || [c.name, c.code, c.email, c.city].some((v) => String(v || '').toLowerCase().includes(q))));
    if (!list.length) {
      return fill($('customers'), empty(data.customers.length ? 'No customers match these filters.' : 'No customers yet. They appear here when they sign up.'));
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    fill($('customers'), table(['Customer', 'City', 'Status', 'Plan', { label: 'Price', num: true }, 'Paid until', 'Joined', ''], list.map((c) => {
      const s = c.subscription;
      return el('tr', {},
        customerCell(c),
        el('td', { text: c.city || '' }),
        el('td', {}, stateNode(stateOf(c))),
        el('td', { text: s ? s.plan_name : '' }),
        el('td', { class: 'num', text: s ? `${money(s.price)}${s.billing_cycle && s.billing_cycle !== 'MONTHLY' ? ` / ${s.billing_cycle.toLowerCase()}` : ''}` : '' }),
        el('td', { text: s ? day(s.expiry_date) : '' }),
        el('td', { class: 'nowrap', text: day(c.created_at) }),
        el('td', { class: 'actions' }, actionButtons(c)));
    })));
  }

  function renderPayments() {
    if (!data.recent_payments.length) return fill($('payments'), empty('No payments yet.'));
    fill($('payments'), table(['When', 'Customer', { label: 'Amount', num: true }, 'Result'], data.recent_payments.map((p) => el('tr', {},
      el('td', { class: 'nowrap', text: when(p.at) }),
      el('td', {}, chip(p.product), ' ', p.customer_name),
      el('td', { class: 'num', text: money(p.amount) }),
      el('td', {}, el('span', { class: `state state-${p.status === 'PAID' ? 'ACTIVE' : 'EXPIRED'}`, text: p.status === 'PAID' ? 'Paid' : p.status === 'FAILED' ? 'Failed' : p.status }))))));
  }

  function auditDetail(a) {
    if (a.action === 'SUBSCRIPTION_EXTENDED' && a.details?.days) return `${a.details.days} days`;
    return '';
  }
  function renderAudit() {
    if (!data.audit.length) return fill($('audit'), empty('Suspensions, reactivations and extensions you make here are listed with their reasons.'));
    fill($('audit'), table(['When', 'Customer', 'Action', 'Reason'], data.audit.map((a) => el('tr', {},
      el('td', { class: 'nowrap', text: when(a.at) }),
      el('td', {}, chip(a.product), ' ', a.customer_name || a.customer_id || ''),
      el('td', {}, ACTION_LABELS[a.action] || a.action, ' ', el('span', { class: 'sub', text: auditDetail(a) })),
      el('td', { text: a.reason || '' })))));
  }

  function render() {
    renderErrors();
    renderKpis();
    renderAttention();
    renderRenewals();
    renderPlans();
    renderCustomers();
    renderPayments();
    renderAudit();
    $('updated').textContent = `Updated ${timeFmt.format(new Date(data.as_of))}`;
  }

  async function load() {
    $('updated').textContent = 'Loading…';
    try {
      const res = await fetch('/owner/api/overview', { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      if (res.status === 401) return window.location.assign('/owner/login');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
      render();
    } catch (err) {
      $('updated').textContent = `Couldn’t load figures (${err.message}). Use Refresh to try again.`;
    }
  }

  // ---- actions -------------------------------------------------------------------------------------------
  const dialog = $('action-dialog');
  function openDialog(c, action) {
    pending = { product: c.product, id: c.id, action, name: c.name };
    const product = PRODUCT_NAMES[c.product];
    const copy = {
      suspend: [`Suspend ${c.name}?`, `Everyone at this ${c.product === 'hospital' ? 'hospital' : 'agency'} loses access to ${product} until you reactivate it. Their data is kept.`, 'Suspend'],
      reactivate: [`Reactivate ${c.name}?`, 'Their users can sign in again. Their subscription dates are unchanged.', 'Reactivate'],
      extend: [`Extend ${c.name}’s subscription`, `Adds days to the paid-until date (from today if it has already passed). Currently ${c.subscription?.expiry_date ? day(c.subscription.expiry_date) : 'not set'}.`, 'Extend'],
    }[action];
    $('action-title').textContent = copy[0];
    $('action-text').textContent = copy[1];
    $('action-confirm').textContent = copy[2];
    $('days-field').hidden = action !== 'extend';
    $('action-days').value = '30';
    $('action-reason').value = '';
    $('action-error').hidden = true;
    $('action-confirm').disabled = false;
    dialog.showModal();
    $('action-reason').focus();
  }

  $('action-cancel').addEventListener('click', () => dialog.close());
  $('action-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!pending) return;
    const reason = $('action-reason').value.trim();
    const errorBox = $('action-error');
    const showError = (msg) => { errorBox.textContent = msg; errorBox.hidden = false; };
    if (reason.length < 3) return showError('Write a short reason; it is kept in the audit history.');
    const body = { reason };
    if (pending.action === 'extend') {
      const days = Number($('action-days').value);
      if (!Number.isInteger(days) || days < 1 || days > 365) return showError('Days must be a whole number from 1 to 365.');
      body.days = days;
    }
    $('action-confirm').disabled = true;
    try {
      const res = await fetch(`/owner/api/customers/${encodeURIComponent(pending.product)}/${encodeURIComponent(pending.id)}/${pending.action}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 401) return window.location.assign('/owner/login');
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
      dialog.close();
      pending = null;
      await load();
    } catch (err) {
      showError(err.message);
      $('action-confirm').disabled = false;
    }
  });

  for (const id of ['f-search', 'f-product', 'f-state']) $(id).addEventListener('input', () => data && renderCustomers());
  $('refresh').addEventListener('click', load);
  load();
})();
