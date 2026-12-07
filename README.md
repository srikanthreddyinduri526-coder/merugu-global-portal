# Merugu Global portal

The company website (both products, live prices, sign-up links) and the owner dashboard for the two SaaS apps:

- **Hospital Management (HMIS)**: Django backend, `/api/v1/platform/...`
- **Matrimonial Management**: NestJS backend, `/api/v1/...`

Small Node (Express) app, server-rendered HTML, no database. Strict Content-Security-Policy (no inline scripts or styles).

## Run the demo (no setup needed)

```
npm ci
npm run demo
```

On Windows you can instead double-click `start-demo.cmd`. It installs dependencies the first time and opens the dashboard in your browser.

- Website: http://localhost:4000
- Owner dashboard: http://localhost:4000/owner. The sign-in page shows the demo email and password.

Demo mode uses invented hospitals and agencies held in memory. Suspend, reactivate and extend all work and are written to the audit list; restarting the demo resets everything. Sign-up buttons go to the contact page unless you set `HOSPITAL_APP_URL` / `MATRIMONY_APP_URL` to running apps. The demo refuses to start with `NODE_ENV=production`, and it skips the authenticator code (the real site always asks for it).

## Run against the real apps

1. `npm run owner:setup -- you@yourcompany.com` prints:
   - the portal's settings (`OWNER_*`, `SESSION_SECRET`, both console keys)
   - `OWNER_CONSOLE_KEY` for each app's backend
   - a password and an authenticator secret (add it to Google or Microsoft Authenticator).

   Nothing is written to disk.
2. Put the portal values in `.env` (see `.env.example`). Set each `OWNER_CONSOLE_KEY` on its app backend and restart it.
3. Run `node --env-file=.env server.js`.

## What the dashboard shows

- **Figures across both products:** customers, active, trial, payment overdue, expired, suspended, monthly recurring revenue, money collected and failed payments in the last 30 days, and sign-ups awaiting approval.
- **Needs attention** (overdue or expired), and **renewals and trial ends** in the next 30 days.
- **Customers by plan**, with each plan's monthly revenue.
- **Every customer**, with search and filters.
- **Actions:** suspend, reactivate and extend (1 to 365 days). Each one needs a reason, which the app keeps in its audit log, and each appears under "Your recent actions".

If one app can't be reached, the dashboard says so and still shows the other.

## Owner console API (implemented in both apps)

Requests send the header `X-Console-Key: <OWNER_CONSOLE_KEY>`. If the key is missing, wrong or shorter than 32 characters, the app answers 404, so the API stays hidden.

| | Hospital (Django) | Matrimony (NestJS) |
|---|---|---|
| Overview | `GET /api/v1/platform/console/overview/` | `GET /api/v1/platform/console/overview` |
| Suspend / reactivate | `POST .../console/customers/<id>/suspend/` (or `reactivate/`) | `POST .../console/customers/<id>/suspend` (or `reactivate`) |
| Extend | `POST .../console/customers/<id>/extend/` with `{"days": 30, "reason": "..."}` | same, without the trailing slash |

The overview response has the same shape in both apps: `product, as_of, currency, counts{...}, mrr, collected_30d, payments_failed_30d, customers[], recent_payments[], audit[]`.

## Deploy (Render)

`render.yaml` defines one Node web service with health check `/healthz`. Set the variables marked `sync: false` in the Render dashboard. In production the app redirects HTTP to HTTPS, sends HSTS, and marks the owner cookie `Secure`.

## Owner sign-in security

- The password is stored as a scrypt hash. Sign-in also needs a 6-digit authenticator code (TOTP).
- After 5 failed attempts in 15 minutes, that IP is locked out.
- The session cookie is HMAC-signed, `HttpOnly`, `SameSite=Strict`, limited to `Path=/owner`, and lasts 8 hours.
- Form posts and API calls must come from the same origin.
- Owner pages send `no-store` and `noindex`.

## Tests

```
npm test
```
