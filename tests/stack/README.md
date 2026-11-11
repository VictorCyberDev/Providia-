# Integrated local acceptance stack

One command proves the whole Ambassador flow in real browsers against real code:

```
node tests/stack/run.cjs
```

Exit code 0 = every assertion passed, 1 = at least one FAIL, 2 = the stack itself could not start. Each assertion prints a `PASS` / `FAIL` / `API-ONLY` line and a summary closes the run. Screenshots go to `tests/stack/screenshots/` and logs to `tests/stack/.work/` (both git-ignored).

## Requirements

Node 22, the `psql` CLI and a local PostgreSQL 16 (defaults: socket `/tmp`, port `5544`, user `postgres`; override with `PGHOST`/`PGPORT`/`PGUSER`), Playwright with Chromium (`playwright-core` from this repo's `node_modules`), and the standalone site checked out at `/home/user/Providia-ambassardor` (override with `STACK_AMBASSADOR_DIR`). Fixed ports: **54321** (shim), **3300** (main app), **3301** (standalone). No Docker, no downloads, no new npm dependencies.

## How long it takes

About 100 s with a warm Next cache (migrations 11 s, builds about 30 s in parallel, scenarios about 60 s). A cold run builds the main app from scratch: about 3 minutes.
`STACK_SKIP_BUILD=1` reuses the existing builds (about 70 s). `STACK_ONLY=1,2,3` runs only some scenarios (later ones depend on earlier state). `STACK_KEEP_UP=1` leaves the servers running afterwards.

## What is REAL

| Piece | How |
|---|---|
| Database | A fresh PostgreSQL database `stack`, built by `scripts/rehearse-migrations.sh` (all migrations plus `tests/sql/*.sql`), then `tests/stack/seed.sql` (one live campaign `ambassador-evergreen` and five accounts). Every assertion that says "database" is a `psql` query. |
| Main Providia app | `next build && next start -p 3300` from this repo (default `.next`; it replaces an existing build there). Real routes, real `proxy.ts`, real `@supabase/supabase-js`, real mail worker, real Paystack webhook and verify code. |
| Standalone Ambassador site | Built with `NEXT_DIST_DIR=.next-stack` inside `/home/user/Providia-ambassardor`, `next start -p 3301`. Nothing in that tree is modified: Next rewrites `next-env.d.ts` and `tsconfig.json` during a build and the runner puts them back. |
| Browsers | Chromium via Playwright, 375x812 mobile for the applicant/ambassador, 1280x800 for the admin. CORS preflights are read from Chromium's own network stack over CDP. |
| Cron routes, webhooks, signatures | Called over HTTP with the real `CRON_SECRET`, real HMAC-SHA512 (Paystack) and real Svix HMAC-SHA256 (Resend). |

## TEST DOUBLES (exactly two)

1. **`supabase-shim.cjs` (port 54321)** stands in for the hosted Supabase project (GoTrue plus PostgREST). It reads users from the real `auth.users` through `psql`, issues and verifies real HS256 JWTs, and runs every REST/RPC call as the `postgres` superuser (the stand-in for the service role). Passwords are plain text in `auth.users.encrypted_password`, the email one-time code is fixed `424242`, CORS is permissive. **It does not enforce row-level security or grants**: those are covered by `tests/sql/*.sql`, not here. PostgREST support is a subset; anything outside it answers `400 PGRST100 "shim does not support ..."` instead of guessing.
2. **`outbound-capture.cjs`** is preloaded into the main app (`NODE_OPTIONS=--require`). It patches `globalThis.fetch` for `api.resend.com/emails`, `api.brevo.com/v3/smtp/email` (appends to `.work/mail.jsonl`, returns `re_<n>` / `<n@stack.test>`) and `api.paystack.co/transaction/verify/<ref>` (answered from `.work/paystack-map.json`). Localhost passes through. Any other host throws and is logged to `.work/blocked.jsonl`; the runner asserts that file is empty. A control file (`.work/mail-control.json`, `{"failNext":1,"status":503}`) injects provider failures.

## Scenarios

1. Sign in on the standalone origin, apply through the real form, real cross-origin preflight (OPTIONS 204, `Access-Control-Allow-Origin: http://localhost:3301`, no `Allow-Credentials`), one `ambassadors` row, exactly 2 notifications, owner and applicant mails, second submit creates nothing.
2. CORS and authorisation negatives with `curl` (hostile origin, no token, expired/forged/tampered tokens, a verified non-admin on every `/api/partners/admin/*` route, derived from the source tree) plus a browser probe of credentialed fetches.
3. Admin review in the standalone UI: approval with no live campaign (UI must say "not ready" and name the failing checks, then Re-provision repairs it), then Ada's approval (all required checks green, 1 mission, 1 canonical link, welcome and owner mails, double click and concurrent replays send nothing twice).
4. Provider outage during an approval: `retry_scheduled`, attempts 1, UI says not sent; the cron (404 without the secret) sends it exactly once.
5. Ambassador activates on mobile, opens `/join/<code>` (redirect, `pv_ref` cookie, visit counter), six referred users through the real signup trigger, real evaluate cron, dashboard numbers hidden below 5 and shown at 5+, matched against the database.
6. Real Paystack webhook route: bad signatures 401, one commission per payment (replays and a wrong-amount verify create none), policy version recorded, commission email, admin approval in the UI, locked and below-minimum payout refusals, payout request in the ambassador UI, admin approves and records the transfer reference, payout email, refunds and reconciliation.
7. Notifications admin page (accepted vs delivery columns), Svix-signed `email.delivered` / `email.bounced`, bounce not overwritten, unsigned/stale/tampered calls answer 404, Process now and Resend.

If a standalone page does not exist when a UI step is reached, that step is driven through the real API and printed as `API-ONLY`. In the last run every UI page existed, so there were none.

## Known limits and observations

- `localhost:3300` and `localhost:3301` share one cookie jar (cookies are scoped by host, not port, and the two are same-site). The runner therefore proves that the standalone client sends no credentials, that a credentialed cross-origin call is blocked by the browser, and that the response is unreadable; it cannot prove "the cookie is not sent" for a simple credentialed GET on localhost (it records what it saw). On the real cross-site deployment SameSite=Lax withholds it.
- Unauthenticated mutating requests (POST/PATCH) with no Origin proof answer `403 forbidden_origin` (the CSRF guard runs before the identity check); with same-origin proof they answer 401. GET answers 401.
- The seed approves no ambassador resources, so the optional provisioning check "Approved resources exist" shows Not met (it is not a required check).

## Refund of an already-paid commission (resolved, decision recorded)

A refund marks a PAID commission `reversed` (payout evidence kept) and raises an `admin_actions` clawback flag; reconciliation reports it as `clawback_outstanding` (never as `payout_total_mismatch`), and an admin clears it with `POST /api/partners/admin/commissions {action:'clawback_resolve', id, note}` (note 10-500 chars; twice gives 409 `bad_transition`). Scenario 6 asserts all of this. The standalone clawback panel is asserted through the UI when the page has it, otherwise the step prints `API-ONLY`.
