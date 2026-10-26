# Security review: public surfaces

Adversarial review of everything an anonymous caller, a malicious partner or ambassador, or a hostile web page can reach: public pages and APIs, embeds,
cron and operator interfaces, source fetching, growth sensing, partners, referrals, distribution and experiments. Branch `ws/sec-public`.
Date of review: 2026-10-26. Reviewer: an automated agent working from the code, a local PostgreSQL and a local production build. No hosted system was touched.

## 1. Scope

Routes: `src/app/api/{public,indexnow,cron,growth,partners,embed,experiments,t}`, `src/app/(web)/{embed,partners,providers,newsroom,today}`, `src/app/join`.
Libraries: `src/lib/{discovery,sources,growth,partners,widgets,referral,distribution,authority,today,experiments,collector}`, `src/proxy.ts`, `next.config.ts` headers.
Migrations: 0040-0044, 0065-0091, 0096-0097 (read and exercised), plus the new 0110-0113.

## 2. Method

* Read every in-scope route, handler and SQL function with an attacker's questions: who can call it, what does it trust, what does it return, what happens twice, what happens at the same moment.
* Reproduced each suspected problem before fixing it (a failing test or a SQL transcript), fixed it, and left the test in the repository.
* Handler-level tests call the real route modules and request handlers with hostile inputs, with the database replaced by in-memory fakes that implement the same contract.
* SQL tests run on a freshly rebuilt local PostgreSQL (`scripts/rehearse-migrations.sh`, 96 migrations) and, for races, with real parallel `psql` sessions.
* A production build (`next build`) was served with `next start` and probed with `curl` (section 6).
* Existing M1-M10 behaviour, other workstreams' tests and `src/lib/paystack.ts`, `src/lib/payments.ts`, `src/app/api/pay/**` and billing migrations were not touched. No test was weakened; three existing tests were extended
  (a fake database gained the two new outreach calls, a SQL test now takes the claim before the send, a migration spec also reads 0110 for function existence).

## 3. Findings

Severity is the impact if exploited by the stated attacker, assuming the system runs as documented.

| ID | Severity | Surface | Status |
|---|---|---|---|
| PUB-01 | High | partner outreach e-mail | fixed (0110) |
| PUB-02 | Low | cron and IndexNow secret check | fixed |
| PUB-03 | Medium | `/api/t` collector | fixed |
| PUB-04 | Medium | search-term sink (`growth_record_search_term`) | fixed (0111) |
| PUB-05 | Low to Medium | Atom feeds and sitemaps | fixed |
| PUB-06 | Low to Medium | experiment exposure and metric beacons | fixed |
| PUB-07 | Medium | referral anti-abuse network cap | mitigated (0112), residual risk remains |
| PUB-08 | Low | newsroom official-source links | fixed (render filter, 0113) |
| PUB-09 | Low | `/join/<code>` invite links | fixed |

### PUB-01 (High) Partner outreach could be e-mailed twice

* Attacker: an admin double-clicking, a retry after a timeout, two admins at once (no external attacker needed). Impact: a real organisation receives the same cold message two or more times; the cool-down and "one open outreach" rules exist to prevent exactly this.
* Cause: `dispatchOutreach` ran pre-flight (a read) -> `sendEmail` -> `partners_mark_dispatched`. Nothing between pre-flight and mark was exclusive, and `partners_mark_dispatched` did not check that the outreach was still `planned`, so the second mark was a silent no-op after a second e-mail. It could also move a `declined` outreach back to `sent`.
* Repro (before): SQL transcript with the old function: two pre-flights both `ok=true`; two marks both `sent=true`; `provider_message_id` overwritten by the second. Reproduced in this session; the old function body is reproduced in the comment of migration 0110.
* Fix: migration `0110_outreach_send_claim.sql`: table `partner_outreach_send_claims` (one row per outreach), `partners_claim_send()` (pre-flight again under a row lock, then the claim; the loser gets `send_in_flight`), `partners_release_send_claim()` (only after a definite "not accepted"), and `partners_mark_dispatched()` now refuses to leave anything but `planned`, re-checks approval and blockers, and needs a live claim for mode `email`. `src/lib/partners/outreach.ts` claims before the mailer, keeps the claim if the mailer throws (outcome unknown: never auto-resent; a person uses `confirm_sent`), releases it on a refusal.
* Tests: `tests/sql/security-public-outreach.sql` (claim, loser, release, replay, closed outreach cannot become sent, suppression found at claim time, grants); `tests/sql/security-public-concurrency.sh` (12 real sessions race the claim: exactly one wins; 12 race the mark: exactly one records); `tests/unit/security-public-outreach.spec.ts` (7 handler-level cases including 2 and 10 concurrent dispatches sending once); `tests/sql/partners-outreach.sql` updated to claim first.
* Residual: a mailer timeout after the provider accepted the message returns "not accepted" and releases the claim, so a deliberate retry could duplicate it. Closing that needs a provider idempotency key (integration note 2).

### PUB-02 (Low) Cron secret compared with `!==`

* Attacker: anonymous, over the network. Impact: practically unexploitable timing side channel; the other cron routes already used `timingSafeEqual` through `cronSecretOk`, these two did not.
* Cause: `/api/cron/[job]` and `/api/indexnow` used `authorization !== \`Bearer ${secret}\``.
* Fix: both use `cronSecretOk` (SHA-256 of both sides, then `timingSafeEqual`).
* Tests: `tests/unit/security-public-cron.spec.ts`: every cron, partners, experiments-sweep and IndexNow route, for every method it exports, answers 404 for 17 header shapes (missing, empty, wrong, no scheme, lower-case scheme, Basic, double space, prefix, suffix, duplicated header, secret in another header or cookie, method-override header, 60 KB value, Latin-1 look-alike, the growth operator token on a cron route), for the secret in the query string or body, for an unset `CRON_SECRET` with `Bearer undefined`, and for unknown or traversal-style job names; a source-level regression test fails if any of these routes compares the secret with `===` or `!==`.
* Note: a header value with trailing blanks is trimmed by the Fetch API before the code sees it. That is HTTP semantics, not a bypass.

### PUB-03 (Medium) The analytics collector stored attacker text, trusted any volume and could leak IPs

* Attacker: anonymous. Impact: arbitrary short text (page path, `utm_*`, referrer) reached `analytics_events` and from there, once five "visitors" (a visitor id is a hash of day, IP and User-Agent; the attacker picks the User-Agent) are faked, `growth_sense_pages` / `growth_sense_referrers`, which an external LLM operator reads. That is an injection channel into an automated decision loop. Separately, when `CRON_SECRET` was unset the visitor hash was a hash of public data only, so stored ids could be reversed by enumerating IPv4 space. No rate limit and the body was read before the size check.
* Fix: `src/lib/growth/collect.ts` (route is now a thin wrapper): a random per-process salt when `CRON_SECRET` is missing or short; paths limited to URL-safe site paths (query and fragment cut, sentences, spaces, escapes, `..` and `//` dropped, private-id collapsing kept); UTM values limited to lower-case machine tokens; referrer limited to a host name; a per-client 240/min limiter; the declared `Content-Length` is checked before the body is read. The answer is always 204.
* Tests: `tests/unit/security-public-collect.spec.ts` (16 cases): hostile fields are dropped, not repaired; bots, bad JSON, non-object JSON, bad kinds, oversize; the limiter and its reset; the address never appears in any stored row or call; a database failure is swallowed; the salt is never empty and the hash formula is unchanged when a secret exists.

### PUB-04 (Medium) The search-term sink accepted personal data, sentences and floods

* Attacker: anonymous. Impact: phone numbers written with spaces ("0803 123 4567"), URLs without a slash, instruction-like sentences aimed at the LLM operator, and unlimited rows per visitor were stored in `growth_search_terms`. The `@ / \`, six-digit and length guards missed these.
* Fix: migration `0111_search_term_hardening.sql` replaces `growth_record_search_term` (same owner, search_path pin and grants): closed character set, at most 5 digits, at most 8 words, no web address, 25 rows per visitor per day, 300 rows per minute overall; plus the same gate in `searchTermProblem()` before the RPC.
* Tests: `tests/sql/security-public-search-terms.sql` and the collector spec use the same refused and accepted lists (21 refused, 11 accepted); the per-visitor and per-minute caps; the k-anonymity threshold (5 distinct visitors) still holds; ownership and grants unchanged. `tests/sql/growth-sensing.sql` still passes.
* Residual: terms that look like a person's name are indistinguishable from a topic; they are protected only by the k >= 5 threshold. `rc` (result count) is client-reported.

### PUB-05 (Low to Medium) One control character made a feed or sitemap unparseable

* Attacker: anyone who can influence a stored title (a scraped page). Impact: XML 1.0 forbids C0 controls, U+FFFE/U+FFFF and unpaired surrogates even when escaped; a conforming parser rejects the whole document, so one title breaks the Atom feeds, the sitemaps or the newsroom feed for every reader and crawler.
* Fix: `src/lib/discovery/xml.ts` (`xmlEscape`) used by `feeds.ts`, `sitemaps.ts` and `today/atom.ts`.
* Tests: `tests/unit/security-public-collect.spec.ts` (PUB-05 block): hostile titles in an Atom feed, a sitemap and the newsroom feed contain no forbidden character; valid text, emoji and accents are unchanged. JSON-LD was checked separately (section 5).

### PUB-06 (Low to Medium) Experiment beacons were unthrottled

* Attacker: anonymous. Impact: every `POST /api/experiments/exposure|metric` costs a database read of the running experiments and a write, with no credential and no limit. The documented ability to inflate one's own exposures is a separate, accepted limit.
* Fix: per-client 120/min limiter in `handlePublicEvent` (429 with `Retry-After`, before any database call).
* Test: `tests/unit/security-public-collect.spec.ts` (PUB-06 block).

### PUB-07 (Medium) The per-network referral cap could be skipped by not recording a network

* Attacker: a malicious referrer or ambassador with many throwaway e-mails. Impact: the cap (2 accounts per referrer and network) and the same-network hold only run inside `referral_record_network`, which is a best-effort browser call. `referral_evaluate` never required it, and the "behaviours" that activate an account (profile fields, a saved id, an application in progress) are written by the account itself. Confirmed e-mail + two trivial behaviours + 24 hours activated each account; the referrer's Plus reward follows at the goal.
* Fix: migration `0112_referral_unrecorded_network_cap.sql`: per referrer, at most `referral_max_unrecorded_network` (default 10) accounts with no network code activate unreviewed; further ones are held (`network_unrecorded`) for the existing admin review, and a reviewed account is not held again. Accounts that did record a network are unchanged.
* Test: `tests/sql/security-public-referral.sql` (6 sock puppets with an allowance of 3: 3 activate, 3 held, held accounts have no `activated` event, a recorded network is unaffected, release works, the allowance is per referrer, no reward from held accounts, no client can call any referral function). `tests/sql/partners-referral.sql` passes unchanged.
* Residual risk (honest): this raises the price of the attack from "N e-mails" to "N distinct networks"; it does not make sock puppets impossible, because behaviours remain client-written and networks can be rented. A stronger rule needs server-observed behaviour (for example a first completed lesson or a verified application step) as activation evidence. Also, anyone can sign up with a victim's code and fill the victim's 24-hour velocity budget, causing the victim's genuine referrals to be held until an admin releases them (low impact, noted).

### PUB-08 (Low) A stored `javascript:` official source could be offered as a link

* Attacker: the external growth operator (which can be steered by injected text) or a compiler bug. Impact: `growth_content_sources.ref` of type `official_url` is rendered as an anchor target on the public newsroom. React 19 blocks `javascript:` at render time, so this is defence in depth.
* Fix: `publicWebUrl()` in `src/lib/today/view.ts` drops anything that is not an http(s) address without spaces, quotes or angle brackets; migration `0113_content_source_scheme.sql` (`NOT VALID`) requires an `official_url` source to carry a web address in `ref` or `url`. The first draft of the constraint required `ref` to be a URL and broke the operator's documented shape (`ref` an identifier, `url` the address); `tests/sql/growth-core.sql` caught it and the rule was relaxed accordingly.
* Tests: `tests/sql/security-public-content.sql`, `tests/unit/security-public-render.spec.ts`.

### PUB-09 (Low) `/join/<code>` hit the database without limit

* Attacker: anonymous. Impact: each request costs an RPC (and a counter write for a real code). Open-redirect and header-injection attempts were tested and fail (section 5).
* Fix: 120/min per client; over the limit the visitor still reaches `/signup`, but nothing is counted and no cookie is set.
* Test: `tests/unit/security-public-render.spec.ts` (PUB-09 block).

## 4. Hardening regression tests that found nothing (kept permanently)

* `tests/sql/security-public-grants.sql`: the privilege boundary, read from the live catalogue after all migrations. `growth_owner` and `experiments_owner` hold privileges only on `growth_*` / `experiment_*` tables (nothing in `auth`, `private`, `storage`, `vault`, `profiles`, payments, subscriptions, `user_state`, `learner_evidence`, `learn_*`, certificates, referral or provider tables); both are plain `nologin` roles; every `growth_api_*` (27) and `experiments_api_*` (16) function is `SECURITY DEFINER`, owned by its role and closed to `anon`/`authenticated`; no other `SECURITY DEFINER` function is callable by a client outside a reviewed list of 13 member-facing functions; every `public` table has RLS; no machine-facing table is writable (or anon-readable) by a client; every client-readable view is `security_invoker`.
* `tests/sql/security-public-concurrency.sh`: 12 sessions fire the same `Idempotency-Key` at `growth_api_record_decision`: exactly one decision row, one answer. `tests/sql/authority-concurrency.sh` (existing) re-run: 60 distribution jobs, 8 workers, each claimed once; recipient reservation and enqueue are exactly-once.
* `tests/unit/security-public-fetch.spec.ts` (59 cases): SSRF parser tricks (userinfo, backslash, fragment and query confusion, full-width and circled digits, ideographic full stop, `0x`/octal/decimal IPv4, IPv4-mapped and compatible IPv6, 6to4, zone ids, metadata names, case and trailing-dot variants, percent-encoded hosts, `file:`, `gopher:`, non-default ports): none is accepted; every redirect status to every internal target dies; a mixed public/private DNS answer is refused; a gzip bomb is not inflated; an endless or mislabelled body is cut at the cap or deadline.
* `tests/unit/security-public-embed.spec.ts` (10 cases): the widget response depends on the URL only (Host, X-Forwarded-Host, Origin, Referer, Cookie, Accept-Language, Authorization and User-Agent change nothing, so a cache without `Vary` cannot be poisoned); no cookie, no `X-Frame-Options`, framing only through CSP `frame-ancestors`; an origin list cannot smuggle CSP directives or CR/LF; hostile query parameters never reach headers or body; a spoofed `X-Forwarded-For` does not buy a fresh limiter bucket when `x-real-ip` is present; the limiter is bounded; unknown and malformed keys are indistinguishable from no key; the header configuration gives every path except `/embed/**` (including `/embedded`, `/embed`, `/api/embed/...`, `//embed/...`) `X-Frame-Options: DENY`, nosniff, the referrer policy and the permissions policy.
* `tests/unit/security-public-render.spec.ts` (8 cases): `</script>`, `<!--` and U+2028/9 cannot break out of JSON-LD (also through a real entity with a hostile title); the public API serialises no field named like an internal or personal one in any collection (keys of every entity of every collection, up to 20 pages); pagination abuse is rejected or bounded; invite links only ever redirect to `/signup`.

## 5. Surfaces examined with no finding (and why)

* Operator token (`/api/growth/*`, `/api/experiments/*`): 404 for anything not exactly `Bearer <32+ char token>`; constant-time over fixed-length digests; the token is never read from a query string; verbs are an own-property allowlist (`__proto__` is 404); HEAD is not a write; write verbs need an idempotency key; the SQL functions run as a role that can touch only its own tables (section 4). Existing `tests/unit/growth-auth.spec.ts` plus the cron spec above.
* Replay and double fire: `growth_idem_check` takes an advisory lock on (verb, key), so concurrent identical requests serialise; proven with 12 real sessions.
* Distribution double send: `distribution_claim` uses `FOR UPDATE SKIP LOCKED`; a lease that expires becomes `indeterminate`, never auto-retried; per-recipient reservation is exactly-once; proven with the existing concurrency script.
* SSRF: `safeFetch` validates every hop, pins the validated address (no second lookup), refuses IP literals in every notation, internal names, credentials, non-default ports, non-text content and oversize bodies, and enforces one deadline over all hops. The only other `fetch(` calls with non-literal targets are the growth sitemap adapter (own origin, same-origin children only, `redirect: "error"`) and `fetch(DEPLOY_HOOK)` (an environment value). Fixed provider endpoints (Groq, Brevo, Resend, Telegram) take no scraped data in the URL. User-submitted correction URLs are stored, never fetched.
* Embeds: output is escaped everywhere, links are slug-built same-site paths, the CSP is `default-src 'none'` with at most one hashed script, no cookie is set, `X-Frame-Options` is absent only under `/embed/**`, partner keys are public attribution and grant nothing (their space, 36^12, is not enumerable; an unknown key is served anonymously).
* Public API: read-only, `Access-Control-Allow-Origin: *` is safe because no route uses credentials or cookies; page size is capped at 100, pages at 1,000,000; identifiers must match a slug pattern; scam-warning listings are not exposed.
* Ambassadors: the dashboard returns aggregates only, k >= 5 per cell with complementary suppression; the status graph is enforced by a trigger; an ambassador cannot undo an admin pause.
* Outreach other than PUB-01: approval is of the exact hash, editing withdraws it, the operator role cannot approve or dispatch (database trigger), recipients must sit under a verified provider domain (look-alike domains and multi-address values are refused by SQL and by the `provider_contacts` value constraint), suppression and cool-down are enforced at send time.
* IndexNow key file: served only when the path equals `INDEXNOW_KEY`; the key is public by protocol; the rewrite cannot shadow a real file.
* Corrections intake: strict schema, honeypot, body cap, per-client and per-provider limits, claims are never applied automatically, no stored identifier is echoed.

## 6. Production smoke (run)

`next build` and `next start` (port 3977, `NEXT_PUBLIC_DEMO_MODE=1`, test secrets, no database). A temporary `turbopack.root` was needed because `node_modules` is a symlink; it was reverted before committing.

* `/embed/v1/opportunities?key=pk_abcdefgh1234&resize=1`: 200, `content-security-policy: default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-...'; base-uri 'none'; form-action 'none'; connect-src 'none'; object-src 'none'; frame-ancestors https:`, `referrer-policy: no-referrer`, `permissions-policy: camera=(), microphone=(), ...`, `cross-origin-resource-policy: cross-origin`, `x-robots-tag: noindex`, no `x-frame-options`, no `set-cookie` (also when `x-vercel-ip-country` is sent; `/` does set `pv_country`).
* `/` and `/api/public/v1/*`: `x-frame-options: DENY`, nosniff, `strict-origin-when-cross-origin`, `camera=(self), microphone=(self)` on pages.
* `/embed/v1/embed.js`: CORS `*`, JavaScript content type.
* Hostile embed parameters (`theme`, `path`, `key`): 0 `<script` in the body.
* Embed flood: 60 x 200 then 429 with `retry-after`, `cache-control: no-store`, `x-ratelimit-*`.
* Cron, indexnow, growth and experiments routes: GET, POST and HEAD without the secret are 404 (405 for GET/HEAD on the POST-only IndexNow routes); path variants (`..`, encoded `%67rowth`, `;x=1`, `%00`, upper case), the token in the query string and a valid secret with an unknown job are 404; a double slash or a trailing slash is a 308 to the same protected route.
* `/api/t`: 204 for a valid and for an oversized body. `/<INDEXNOW_KEY>.txt`: 200 with the key, a wrong key 404.
* With the real secret and no database the jobs answer a generic 500/503 with no body detail.

## 7. Not covered, or needs live testing

* Anything that needs the hosted stack: pg_cron calling the routes with the real vault secret, Supabase RLS through PostgREST with real JWTs, the Vercel edge (`x-real-ip` / `x-forwarded-for` overwrite, the CDN honouring `s-maxage` and the absence of `Vary`), Vercel firewall rules, real mail provider behaviour.
* The in-process rate limiters (embeds, public API, `/api/t`, experiments beacons, `/join`, corrections) are per serverless instance; the hard limit has to be a Vercel firewall rule (integration note 7). Off Vercel, `x-forwarded-for` is attacker-controlled and would let a client choose its bucket; the code prefers `x-real-ip`.
* Partner widget keys are public: a third party can burn a partner's daily cap or per-minute budget by loading widgets with the partner's key from many networks. The cap check is also check-then-insert (can overshoot slightly). Mitigation needs referrer or origin binding (the iframe snippet sets `referrerpolicy="no-referrer"`, so it is not available today).
* Collector (pre-existing design): scraped page text is given to an LLM and a listing can be published automatically when the model says the official page "confirms" it. A hostile post or official page can steer that model; the official URL is not restricted to a domain related to the named provider. Recommended: a human or an M3 verification step before `live`, and an allowlist or a provider-domain match for `officialUrl`.
* Admin gate does not check e-mail confirmation (integration note 1). No site-wide CSP (note 3). `src/lib/search/sitemaps.ts` and `app/api/today/personal` not changed (notes 4, 5).
* Not fuzzed or load tested: no property-based fuzzing, no load test, no browser (Playwright e2e) run, no dependency audit (`npm audit`), no review of `src/app/api/{admin,ai,pay,account,letters,learn,career,mastery,launch}` (other owners).
* Local database only: the SQL was proven on a rebuilt PostgreSQL with Supabase stubs, not on the hosted project; `create or replace` on a function owned by `growth_owner` (0111, 0112) relies on the migrating role being a member of that role (granted in 0065).

## 8. What was verified by running, and what was only read

Run (all in this worktree, after the last code change):

* `npx tsc --noEmit`: clean. `npx eslint src/lib src/app tests/unit/security-public-*.spec.ts`: 0 errors (4 warnings, all in files this review did not touch).
* The whole unit project (`npx playwright test --project=unit`, `NEXT_PUBLIC_DEMO_MODE=1`): 1946 passed, 7 skipped (not from this review), 0 failed. The new security specs account for 129 of those: cron 29, collector and XML and beacons 16, outreach 7, render/API/JSON-LD/invite 8, embed and headers 10, fetch 59.
* `scripts/rehearse-migrations.sh` on a fresh database (`REHEARSAL_DB=sec_public_ws`): 96 migrations and every `tests/sql/*.sql` passed, including the five new `tests/sql/security-public-*.sql`.
* `tests/sql/security-public-concurrency.sh` (12 parallel sessions: outreach claim, outreach mark, idempotency key) and `tests/sql/authority-concurrency.sh` (existing): passed.
* `next build` and the section 6 `next start` smoke.

Not run: the Playwright e2e projects, `npm audit`, anything against a hosted database.

Read only (not executed): `src/lib/collector/pipeline.ts` (prompt-injection analysis), `src/lib/reminders.ts` (unsubscribe signature), `src/domain/distribution/channels/email.ts`, the ambassador and widget SQL (0077, 0079) beyond what the SQL tests exercise, `search/sitemaps.ts`. The Vercel and Supabase dashboards were not accessible.

One soft edge in PUB-07: the unrecorded-network allowance is a count-then-update, so two evaluations of the same referrer's accounts at the same instant can exceed it by a few accounts. It is a brake, not a quota.
