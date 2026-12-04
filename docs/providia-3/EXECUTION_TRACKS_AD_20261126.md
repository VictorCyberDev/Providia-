# PROVIDIA 3.0 — TRACKS A–D EXECUTION LEDGER
Date: 2026-11-26 (Africa/Lagos). Status: **SUBSTANTIVE SOURCE WORK / NO COMMISSIONED RELEASE**.

## Authority and full scope
The 633-line founder-approved `PROVIDIA_3_0_TRACKS_A_TO_D_COMPLETE_EXECUTION_MANDATE.md` was read, including V2 and all 100-course hypotheses. All M00–M15 are still active; no milestone was accepted solely because its code exists.

## Current exact git lineage
- Production Vercel READY: `dpl_4TYswbEmXA89oxo4GYEaQmVKX3xe`, SHA `abfd04908cbb0bb26f54f30a75e99648efdb21ee`, includes merged PR #41 scholarship SEO conversion.
- Existing PR #34 (DRAFT) SHA `588888b316be5ba2aa65cf7021916dfe9abddf92`, preserved.
- Existing PR #40 (DRAFT) SHA `796e8b5738b73c1f550151c7c94371523e8e7f6d`, preserved, stacked on #34.
- New integration PR #42: `providia-3/tracks-a-d-integration-20261126`, base production. Initial actual TWO-PARENT merge `7cb6dc486f62a286e898395d24b28a1905d83f59` joins PR #40 + production head and overlays the SIX production PR #41 blobs exactly. GitHub comparison initially showed 101 commits ahead of production, zero behind. Re-fetch latest PR #42 head before further edits.
- Before this ledger, observed PR #42 head: `48b3a6de8bdcc3d9f1f76ebea637b948fd358f86`. Latest workflow runs `45834403337` (database) and `45834403288` (CI) failed at runner initialization: **steps=null, logs_url=null**. This does NOT mean test assertions failed or passed.
- NO production deploy, merge, data mutation or payment performed. Migration 0140/0141 staged only; `SIGNUP_COMPLETION_GATE` remains OFF unless explicitly configured and validated.

## Track A — real source functionality / not accepted
1. `supabase/migrations/0141_signup_completion_authority.sql` (depends on staged `0140_signup_country_confirmation.sql`): migration-time one-time legacy snapshot, private consent/country ledger, RLS, service-role-only RPC; safe if reapplied because legacy snapshots cannot rescoop post-launch accounts. **Not applied**.
2. `src/lib/auth/signup-access-policy.ts` + `src/lib/auth/signup-access.ts`: pure complete/incomplete/grandfather decision and server-only database status. No date cutoff or user-writable profile as authority.
3. `src/lib/supabase/server.ts`: authenticated API helpers reject incomplete new users when gated; `src/app/api/profile/signup-completion/route.ts`: authenticated, origin-protected, body-limited, validated country and Terms RPC. `src/app/api/profile/signup-status/route.ts`: private yes/no completion status. All implementation **source only**.
4. `src/components/auth/finishGoogle.ts`, `src/components/auth/screens/SignupGoogle.tsx` and `src/app/(auth)/signup/complete/page.tsx`: interrupted OAuth/email completion; no cross-user inherited optional consent. `src/app/app/layout.tsx` and `src/lib/learn/auth.ts`: direct authenticated app and Learn authorization gate when enabled.
5. Previous PR #40 signup UI guards and `?chooser=1` guard preserved. Legacy access kept. **Guardians, direct Supabase RLS access to personal tables and real-email/Google tests remain unverified**; do not turn on the flag until comprehensive review.

### Tests executed and not executed
- Local isolated Node v22 TypeScript-strip tests for the `signup-access-policy.ts` policy (6) and `analytics-privacy.ts` policy (5): **11 passed, 0 failed** on 2026-11-26. TypeScript isolated privacy policy compilation passed; policy test local source is a reconstructed copy, not full exact-head repository checkout. Trace: `/mnt/data/providia-tracks-ad-test-20261126.log` inside current session only.
- `tests/unit/signup-access-policy.test.mjs` and `tests/unit/analytics-privacy.test.mjs` source committed.
- `.github/workflows/ci.yml` now invokes `npm run test:policy` on its existing Node 22 runner; `package.json` adds command. `playwright.config.ts` excludes Node policy tests from its Playwright unit collection; all 168 existing `.spec.ts` unit tests remain.
- Staging-only `tests/sql/signup-country-authority.sql` asserts private table RLS and grants after 0140+0141. **Not executed**, because migrations remain unapplied.
- Full repository `npm ci`, `npm run typecheck`, lint, Next build, full browser/a11y/security, authenticated account/guardian/legacy, SQL rollout/rollback tests: **NOT RUN**. No permitted full checkout in this session's local shell; private github.com DNS resolution unavailable, GitHub Actions has no steps. **NO-GO**.

## Track B — Learn, practical work, career
- Discovered 200 authored canonical full-course JSON files and 200 curriculum matrix entries in source (all must be individually content/rights/UX audited). Nine course version rows registered in production; these numbers represent different things.
- 100 mandated short-course titles tracked in `docs/providia-3/COURSE_CANDIDATES_100.json`, five batches of 20. All compared lexically against 200 historical titles: 30 need overlap review; five strong title collisions. Screening does NOT establish semantic novelty or demand.
- One complete unreviewed 45-minute **draft** `content/courses/_drafts/google-search-console-basics.json` (3 substantive lessons, 390/400/387 explanation words, 6 scored items, 4 project deliverables, rubric, official references). Original accessible source asset `public/course-assets/search-console-evidence-map.svg`. Format, length, illustration and answer-key source checks passed when inspecting the exact fetched JSON, but `shortCourseSchema.safeParse`, content audit and in-browser journey were **NOT RUN**.
- Draft's status reflected in 100-record manifest (candidate #24). New `tests/unit/gsc-short-draft.spec.ts` added; NOT RUN. No approved content hash; `content/courses/_matrix/short-v1-approved.json` remains `[]`. **Zero additional courses accepted or published**.
- One specific existing-course visual improvement: `public/course-assets/scholarship-source-verification-map.svg` plus `src/components/learn/CourseTopicVisual.tsx` integrated into `src/app/(web)/learn/[slug]/page.tsx` for `how-to-find-scholarships`. Text-only alternative and rights label included. Original course JSON and progress hashes untouched. This is implemented, NOT browser-verified or deployed.
- Production read-only: 17 enrollments across 14 distinct learners, 16 enrollment rows created in the last 30 days, 0 passed lessons, 0 assessment attempts, 0 completions, 0 certificates. **No authentic learner flow certified**.
- Existing `short-v1` schema, version preservation, scoring and fake-store tests inherited from PR #40. Real authenticated learner to project approval still open.

## Track C — design, experience, behavior
- Preserve P/star/green; A editorial opportunity atlas, B calm progress workspace, C expressive learning and work are founder-selectable UNAPPROVED concept visual directions from earlier design work. None coded globally/deployed; founder selection pending, independent work continues.
- Confirmed existing `src/lib/analytics.ts` did not check optional device cookie analytics consent before sending events. Implemented consent gate via browser state `pv:state:v2` (no circular import with store), pure `src/lib/analytics-privacy.ts`; raw search terms replaced by allowlisted coarse topic buckets. Server collector `src/lib/growth/collect.ts` also reduces even crafted search text to safe topic buckets. Updated `tests/unit/security-public-collect.spec.ts`, policy unit tests. Full browser/collector regression still UNRUN. Do not treat this as accepted until consent/revocation/fallback UI testing.
- Added and **executed read-only SQL** `scripts/sql/providia-3-activation-baseline.sql`, 7/30/90 days. Thirty days: 3,568 view events / 1,524 view sessions; 56 signup-client events; 108 onboarding client events; 27 application-start client events; 5 official-click events. Counts are not user conversions. Visitor continuity, consent and sample/duplicate semantics prevent an accurate funnel rate claim.
- Google Search Console GSC Wizard attempted: connector returned `payment_required` subscription/trial expired; DO NOT pay or claim Search Console data accessed. Public SEO crawl/index/impressions/clicks unverified in this session.

## Track D — growth, commerce, source trust
- Production read-only on November 26: 225 live, 93 expired, 1 rejected collected opportunities. All collector records align with canonical cycle status and deadline (0 mismatch, 0 missing cycle joins); none of 225 currently live records has a past stored deadline. **51 live rows older than 21d**, requiring official-source checks, not arbitrary auto-republication.
- Added `scripts/sql/providia-3-commercial-baseline.sql` and executed read-only: one historical successful nonrefunded NGN payment of 550000 minor units (₦5,500), one historical buyer; **0 active Plus period projections for this payer**, 0 refunded users. Do not claim current paying subscribers or recurring subscription revenue.
- Existing Paystack webhook `src/app/api/pay/webhook/route.ts` checks signature; `src/lib/paystack.ts` confirms external transaction and calls idempotent database RPC. No provider sandbox/refund test this session. Do not change existing safe payment runtime needlessly.
- `Providia Growth Engine` scheduled daily task enabled (last run 2026-11-26 07:35 UTC); original `Providia Completion Recovery` (task ID `6aeaffd85e608191a4d4f9155c9e251e`) disabled since 2026-11-14 because unattended Supabase connector SQL auth required interactive approval. Do not create duplicate or re-enable without authorized unattended access/lease safety.
- No new institutional agreements, signed commercial buyers, sponsored seats, verified new SEO clicks or paid Paths pilots claimed. M13 MCP in PR #34 inherited, still lacks real Claude/ChatGPT live interoperability proof.

## Acceptance classification per milestone (all nonaccepted)
| Milestone | Current evidence | Status |
|---|---|---|
| M00 Truth/security | PR #34 and PR #41 reconciled into draft #42 | INTEGRATED_UNVERIFIED |
| M01 Customer insight | Actual 7/30/90 event report, search privacy changes | IN_PROGRESS |
| M02 Brand identity | Three unapproved visual concepts | AWAITING_FOUNDER_SELECTION |
| M03 Design system | Legacy preserved, topic-specific course UI | IN_PROGRESS |
| M04 Country and signup | Server-only ledger + draft gates, test policies 11/11 isolated | IMPLEMENTED_UNVERIFIED |
| M05 Product experience | Existing pages preserved + learning journey visuals | IN_PROGRESS |
| M06 Learn 3.0 | 200 historical files, 1 new draft, 0/100 accepted | IN_PROGRESS |
| M07 Momentum and career artifacts | Existing application/Vault retained | IN_PROGRESS |
| M08 Paths pilots | Proposal and product design not sold/verified | IN_PROGRESS |
| M09 Commerce products | Existing Paystack preserved, no new Paths orders | IN_PROGRESS |
| M10 Plus | Historic payment, no observed active paid period | IN_PROGRESS |
| M11 Opportunities and SEO | 225 structural live, 51 stale, PR #41 intact | IN_PROGRESS |
| M12 Distribution | Daily task enabled, separate recovery disabled | BLOCKED_AUTHORIZATION |
| M13 MCP | Integrated inherited runtime work, external test absent | IMPLEMENTED_UNVERIFIED |
| M14 Institutions | No signed pilot/permission | EXTERNAL_APPROVAL_DEPENDENT |
| M15 Commissioning | No full exact-head acceptance or production release | NO_GO |

## Exact next executable work
1. Keep PR #42 **DRAFT** and preserve #34/#40. Obtain authorized checkout or functioning CI runner, then `npm ci`, `npm run test:policy`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:unit`, Playwright desktop/mobile/a11y/security. Address actual test failures, not zero-step runner errors.
2. In isolated Supabase STAGING apply migrations 0140 then 0141 and execute `tests/sql/signup-country-authority.sql`; test rollback, service-role permissions, RLS, full email/Google/guardian/legacy, direct API and /app access, consent withdrawal, disabled-flag rollout; do NOT apply to live without green tests.
3. Authenticated *authorized* test learner: enrol in one existing course, complete scored checkpoint + assessment, submit a real project, obtain authorized acceptance and verify completion/certificate and idempotent retry (do not impersonate any user or fabricate a reviewer).
4. Run schema/audit tests for GSC draft; obtain editorial source and individual title-demand verification. Do not add hash to approved manifest or publish before evidence. Audit additional existing courses and then stage five actual 20-course batches with original content.
5. Founder chooses A/B/C; implement approved direction across real components, all screens, interactions, mobile, a11y and performance with actual screenshots.
6. Reverify 51 stale live scholarship cycles against official sources, check PR #41 search index/sitemap and real first-party data once eligible GSC access exists.
7. Resolve unattended growth Recovery permission and shared lease; pilot legitimate Paths/Plus commerce, institutional/MCP integrations and external receipts.
8. Only after exact-head staging results, authorized changes and rollback evidence may M00–M15 be marked ACCEPTED and commissioned.

## Safeguard
This checkpoint is substantive implementation and research, **NOT full completion or production acceptance**. User data, payments, enrollments and production deployments were not altered. No new unlicensed materials, fabricated scholarships, personal data exports, fake test students or paid resources.
