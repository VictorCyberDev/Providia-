# Integration notes: public-surface security review (ws/sec-public)

Changes the orchestrator must apply, or decide, in files this workstream does not own. Everything else from the review is already committed on
`ws/sec-public` (see `docs/SECURITY_REVIEW_PUBLIC.md`).

## Migrations (additive, in the reserved range 0110-0114)

Apply in order. All were replayed on a fresh database by `scripts/rehearse-migrations.sh` together with every `tests/sql/*.sql`.

| File | Finding | What it does |
|---|---|---|
| `0110_outreach_send_claim.sql` | PUB-01 | exclusive send claim for partner outreach; `partners_mark_dispatched` only leaves `planned` and needs a live claim for mode `email` |
| `0111_search_term_hardening.sql` | PUB-04 | `growth_record_search_term` closed character set, digit and word limits, per-visitor and overall caps; index on `created_at` |
| `0112_referral_unrecorded_network_cap.sql` | PUB-07 | per-referrer allowance of accounts with no recorded network (setting `referral_max_unrecorded_network`, default 10) |
| `0113_content_source_scheme.sql` | PUB-08 | `NOT VALID` check: an `official_url` source needs a web address; validate later with `alter table ... validate constraint growth_content_sources_official_web` |

`0111` and `0112` replace functions that already exist (`create or replace`). `0111` replaces a function owned by `growth_owner`; the migrating role must
still be a member of `growth_owner` (0065 grants it). If a hosted migration run fails with "must be owner of function", run the same statement as a
role that is a member of `growth_owner`.

## Shared files this workstream did not edit (apply or decide)

1. `src/lib/supabase/server.ts` and `src/proxy.ts`: the admin gate (`isAdminEmail`) compares the e-mail only. It does not check `user.email_confirmed_at`.
   With Supabase "Confirm email" switched off, anyone could register with an address listed in `ADMIN_EMAILS` and pass `/admin` and every
   `requireAdmin` route. Recommended: require `Boolean(user.email_confirmed_at)` in `userFromCookies` / `userFromRequest` consumers that gate admin,
   and confirm the Supabase setting. Not changed here because it is shared auth code (M1) and cannot be verified without the hosted project.
2. `src/lib/notify.ts` (`sendEmail`): pass an idempotency key to the provider (Resend supports an `Idempotency-Key` header; Brevo has none) using the
   outreach id, so a request that times out after the provider accepted it cannot be repeated by a deliberate retry. Also strip CR/LF from `subject`
   (both providers receive JSON, so there is no header injection today; this is defence in depth).
3. `next.config.ts`: there is no site-wide `Content-Security-Policy`. Adding one needs a nonce or hash for the inline scripts in `app/layout.tsx`,
   `ThemeScript` and `ColdOpen` and a browser pass; recommended as `Content-Security-Policy-Report-Only` first. Embeds already carry a strict CSP.
4. `src/lib/search/sitemaps.ts` has its own XML escape (`escapeXml`) without the control-character handling now in `src/lib/discovery/xml.ts`
   (`xmlEscape`). Switch it to `xmlEscape` (one line). Its URLs are slug-built, so the risk is low.
5. `src/app/api/today/personal/route.ts` (POST, anonymous) compiles an edition from a 16 KB body with no rate limit. Reuse
   `RateLimiter`/`clientId` from `src/lib/widgets/ratelimit.ts` as done for `/api/t`, the experiment beacons and `/join/<code>`.
6. Environment: `CRON_SECRET` has no minimum length (the growth operator token requires 32). It is also the HMAC key of unsubscribe links and the
   salt of the analytics visitor hash. Use at least 32 random characters, and set it in every environment (the collector now uses a random
   per-process salt when it is missing, which is safe but makes visitor ids unstable across instances).
7. Vercel firewall (cannot be done in code, see the not-covered list): rate-limit `/embed/*`, `/api/public/*`, `/api/t`, `/join/*` per IP. The in-process
   limiters are per serverless instance and only a best-effort brake.

## No change needed from the orchestrator

`docs/integration/*.md` pg_cron lines are unchanged: the cron routes still take `Authorization: Bearer $CRON_SECRET`.
