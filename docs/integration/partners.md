# Integration notes: partners, referrals, ambassadors, widgets (M23 + M24)

Everything the orchestrator must apply in files this workstream does not own. Nothing below has been applied.

## 1. `next.config.ts`: let ONLY `/embed/**` be framed (required for widgets to work)

Today every path gets `X-Frame-Options: DENY` from the `/:path*` rule. A header cannot be removed by a later rule (the last rule only overrides a header with the same key), so the global rule must stop matching `/embed/`. Replace the first entry of `headers()`:

```ts
async headers() {
  return [
    // Every page EXCEPT /embed/** keeps the full set, including X-Frame-Options: DENY.
    { source: "/((?!embed/).*)", headers: securityHeaders },
    // Embed responses set their own Content-Security-Policy (frame-ancestors, script, style...), Referrer-Policy and Permissions-Policy
    // in the route handler. Only nosniff is repeated here as a belt and braces. Do NOT add X-Frame-Options or a global CSP to this rule.
    { source: "/embed/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
    {
      source: "/sw.js",
      headers: [ /* unchanged */ ],
    },
  ];
},
```

Checked with Next's own `path-to-regexp`: `/((?!embed/).*)` matches `/`, `/app`, `/api/x`, `/learn/embed/x`, `/embedded` and does NOT match `/embed/v1/funding` or `/embed/v1/embed.js`; `/embed/:path*` matches `/embed/v1/...`. The embed handlers send `frame-ancestors https:` by default and a partner's allow-list when their key has one; the rest of the site stays `DENY`.

Also in `next.config.ts`, trace the authored curriculum into the two places that now read it at request time (the roadmap widget and the widget previews), next to the existing `/learn/**` entries in `outputFileTracingIncludes`:

```ts
"/embed/**": courseFiles,
"/partners/**": courseFiles,
```

Without them the roadmap widget finds no courses on Vercel and lists nothing (it degrades honestly, but it is not what is intended).

If a global `Content-Security-Policy`, `X-Frame-Options` or `frame-ancestors` is added anywhere else (`vercel.json`, a platform rule, `src/proxy.ts`), exclude `/embed/**` from it too, and keep `/api/embed/**` and `/partners/**` on the normal rules.

## 2. `src/proxy.ts`: no cookie on embed responses

The proxy adds the `pv_country` cookie to any matched response. Widgets are cookie-free by contract. Add `embed/` to the matcher's exclusions:

```ts
export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|sw.js|manifest.webmanifest|robots.txt|icon.svg|embed/).*)"],
};
```

(Equivalent: an early `if (request.nextUrl.pathname.startsWith("/embed/")) return NextResponse.next();`.) Nothing else in the proxy needs to change: `/join` is already `noindex` and `/api` is covered.

## 3. Scheduled evaluation (pg_cron, not GitHub Actions)

The activation, outcome and reward rules run when `referral_evaluate` is called. Schedule the batch hourly.

New file `src/app/api/cron/partners/[job]/route.ts` (same convention as `cron/growth/[job]`, so `private.call_collector` works unchanged):

```ts
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export { POST, GET } from "@/app/api/partners/cron/[job]/route";
```

Migration (any free number, for example in the 0090 range):

```sql
-- Rollback: select cron.unschedule('partners-evaluate');
select cron.schedule('partners-evaluate', '25 * * * *', $$select private.call_collector('partners/evaluate')$$);
```

It authenticates with the project `CRON_SECRET` bearer like the other jobs, is idempotent, and examines at most 500 pending or activated referred accounts per run.

## 4. Environment

| Variable | Meaning |
| --- | --- |
| `PARTNER_OUTREACH_SEND` | `1` switches on LIVE sending of approved outreach by email. Unset (default) means dry run and export only |
| `PARTNER_OUTREACH_FROM` | optional sender, default `Providia <partnerships@providia.app>`; the domain must be one the existing `src/lib/notify.ts` provider (Brevo or Resend) is allowed to send from |

No new secret. The network code reuses `SUPABASE_SECRET_KEY` exactly like the free-trial check, so referral and trial network codes are comparable.

## 5. Public surface

* Add to the public sitemap source: `/partners` and `/partners/widgets`. Do NOT add `/partners/ambassador` (it is `noindex`), `/join/**` or `/embed/**`.
* Footer and header: a "Partners" link to `/partners` (footer is enough).
* `docs/PRODUCT-RULES` / privacy copy: the Privacy Policy should say that an invite link carries a code in the strictly necessary `pv_ref` cookie (already listed in the cookie table), that link visits are counted anonymously per link and day, that a keyed one-way code of the network may be compared with the inviter's to detect duplicate accounts (never the address), and that anonymous usage outcomes are counted for invites only when the member has switched on anonymous improvement. Suggested sentence: "If you join through an invite link, we remember who invited you and, to prevent fake accounts, compare a one-way code of your network with the inviter's. We count whether invited accounts became active; the inviter never sees who you are." Widgets: "Providia widgets embedded on other sites set no cookies and record only an anonymous load count per partner."

## 6. Admin operations (API only; admin screens belong to the admin workstream)

All need a signed-in session whose email is in `ADMIN_EMAILS` (bearer token or cookie with same-origin).

```text
GET  /api/partners/admin/ambassadors?status=applied
POST /api/partners/admin/ambassadors   {"action":"transition","id":"<uuid>","to":"approved"}
POST /api/partners/admin/ambassadors   {"action":"campaign","slug":"freshers-2026","name":"Freshers 2026","status":"live"}
POST /api/partners/admin/ambassadors   {"action":"resource","slug":"intro","kind":"message","title":"Intro","body":"..."}      # new draft version
POST /api/partners/admin/ambassadors   {"action":"resource_decide","slug":"intro","version":1,"decision":"approve"}
GET  /api/partners/admin/referrals                                                                                        # held accounts
POST /api/partners/admin/referrals     {"referredId":"<uuid>","decision":"release"}                                      # or "reject"
GET  /api/partners/admin/outreach                                                                                         # eligible targets + queue
POST /api/partners/admin/outreach      {"action":"draft","providerId":"provider:<slug>","utility":"opportunity_feed"}
POST /api/partners/admin/outreach      {"action":"approve","id":"<uuid>","contentHash":"<hash from the draft>"}
POST /api/partners/admin/outreach      {"action":"dispatch","id":"<uuid>","mode":"dry_run"}                              # export | email
POST /api/partners/admin/widgets       {"action":"create","label":"Example University careers","origins":["https://careers.example.edu"]}
```

## 7. Changes this workstream made outside its owned paths (please keep)

* `tests/sql/growth-core.sql` (growth workstream): the outreach line recorded an outreach as `sent` through the operator verb. Migration 0078 deliberately refuses that (no unapproved send, ever), so the test now plans the outreach and asserts the refusal. Nothing else in that file changed.
* Migration 0075 REPLACES four existing functions with compatible versions: `handle_new_user` (referral part is now best effort and accepts tracked link codes), `claim_referral`, `confirm_referral` (no longer rewards), `my_referral_progress` (same keys; `confirmed` now counts activated accounts). If another workstream also edits these, merge by hand: their grants are unchanged.
* `growth_outreach` and `growth_partners` gain columns (all additive, defaults safe); `growth_outreach.topic` is backfilled for existing rows (`legacy-<id>`) so the one-open-per-topic index cannot conflict with old data.

## 8. Verification already done, and what to run at integration

Done here: `npx tsc --noEmit` clean; `npx eslint` clean on the owned paths; `scripts/rehearse-migrations.sh` replays all 64 migrations on a fresh database and runs every `tests/sql/*.sql` including the five `partners-*.sql` files; the `tests/unit/{partners-*,referral-*,widgets-*}.spec.ts` suites pass. At integration: apply sections 1 and 2, then load `/embed/v1/opportunities` inside an iframe on another origin in a real browser and confirm (a) it renders, (b) the response has no `Set-Cookie` and no `X-Frame-Options`, (c) `/app` and `/` still send `X-Frame-Options: DENY`, (d) `/partners/widgets` previews render, (e) `/join/<code>` redirects and sets only `pv_ref`.
