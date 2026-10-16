# Backlog

Out-of-scope findings from R0. Each entry is: what, where, why. None of these were changed in R0.

## Payments and terms

- **Terms and Refund Policy describe behaviour the code does not have.** `src/components/web/legal-content.ts` (Terms "It renews automatically each month until you cancel"; Refunds "If a renewal fails, we'll try again... 3-day grace period"). Checkout is a one-off prepaid payment of 1, 3 or 12 months (`src/lib/paystack.ts`, `src/app/app/plan/checkout/page.tsx` says "Plus doesn't renew automatically", and the receipt email says the same). There is no subscription, renewal or grace-period code. /pricing states only what the code does. The legal text needs an owner or lawyer decision.
- **In-app plan screens use renewal wording.** `src/app/app/plan/page.tsx` shows "Renews {date}" and "Plus will renew as normal"; `src/app/app/plan/cancel/page.tsx` records the cancellation in client state only. Same cause as above.
- **Trial length is hard-coded in several places** (SQL migration 0017, Terms, trial toast text). Only /pricing reads `PLUS.trialDays`.
- **Plus feature lists exist twice** (`src/components/web/PricingView.tsx` and `src/components/plan/pricing.ts`) and their claims ("Unlimited...", "No ads") were not checked against code.

## Claims about freshness

- **Why listings show check dates 18 to 19 days old (found in R0.1, not fixed).** `lastVerified` is set once and nothing automated moves it.
  - The 87 hand-checked records in `content/opportunities/*.json` carry fixed dates: 28 are `2026-09-26` and 59 are `2026-09-27`. `scripts/build-opportunities.mjs` (line 132) copies `r.lastVerified`, so the date only changes if someone edits the file. The only re-check is the optional Claude routine in `docs/DAILY-OPPORTUNITIES.md` step 3 ("re-open the officialUrl of up to 15 live records with the oldest lastVerified"), which is not code and has left no edit since 2026-09-27.
  - Collector rows (`src/lib/collector/pipeline.ts`, `handle()`, line 244) get `lastVerified` = the day they were added and are never touched again: `expire()` only sets `status = 'expired'` when the deadline passes, and no function re-opens an existing listing's official page. The "recheck" method and the `verification` override in the build script have no writer: no content file has a `verification` block.
  - The schedule exists in `supabase/migrations/0005_collector_schedule.sql` (discover every 6 hours, process every 10 minutes, daily at 04:30), but whether it is applied and running in production is not verified here.
  - Fixing it means building a real re-check pass (or running the routine on a schedule). Until then copy must not promise a frequency.
- **Frequency claims removed in R0.1** are listed in the R0.1 report. Remaining ones in app screens only: none found.
- **Scheduled jobs are not verified.** `src/app/api/cron/[job]/route.ts` and the migration above document the jobs, but nothing here shows they run in production.

## Claims inventory leftovers (R0.1)

Public claims found by the R0.1 search that were not fixed. Evidence status is in brackets. The full table is in the R0.1 report.

- **"A person reviews every report" and similar** (`src/app/(web)/contact/page.tsx`, `src/components/scam/ReportSheet.tsx`, `src/components/scam/WarningListing.tsx` "A person on our team is reviewing it", Terms "automated checks and human review"). [Partial: reports are sent to an inbox (`sendToInbox`, `/api/internal/inbox`), but nothing in code shows or enforces human review.]
- **"Never miss a deadline"** (`src/app/(web)/install/page.tsx`). [None: reminders exist but depend on email delivery and the schedule, so "never" is absolute.]
- **Security page "Encrypted everywhere: in transit and at rest" and "HTTPS with HSTS"** (`legal-content.ts`). [Partial: production sends `strict-transport-security: max-age=63072000` (checked live in R0.2, set by the platform, not by `next.config.ts`). Encryption at rest rests on the storage provider, stated only in a code comment in `src/services/supabase/storage.ts`; the storage configuration itself was not inspected.] The documents on this device (IndexedDB copy for offline use) are not encrypted by the app.
- **"Every listing on Providia is checked for this, and anything asking for money is left out"** (`src/components/web/topics.ts` FEES answer). [Partial: listings with scam signals are marked warning and left out of lists; nothing shows every listing is screened for fees.]
- **Title "(Fully Funded and Open Now)" on /scholarships** (`src/app/(web)/scholarships/page.tsx`). [Contradicted in part: the page lists every funding level. Left because it is a ranking page title; owner decision.]
- **Routines and quiet hours are mostly not wired to anything.** Only the "Deadline in N days" condition of a routine changes what happens (`selectedDeadlineDays` in `src/lib/retention/runtime.ts`, which creates in-app notices); the THEN actions ("Remind me at 7 pm and open the draft", "Nudge me on Saturday morning") are not executed anywhere. The quiet-hours setting (`notifications.quietHours`, default 22:00 to 07:00) is read only by settings screens: no sender consults it, and push is not sent (`public/sw.js` "Phase 1 never sends pushes"). In-app copy that still implies more: the Routines subtitle "Small automations that run quietly for you" and the notification settings subtitle "Three channels and quiet hours". Public copy was fixed in R0.2.
- **Sitemap `lastmod` is the build date** for core and discovery pages (`lastModified: today` in `src/lib/search/sitemaps.ts`), not the date the page changed.
- **"Refunds usually arrive within 5 to 10 working days" and "Prices include VAT where it applies"** (`legal-content.ts`). [None in code: bank and tax dependent.]
- **"Official letterheads for 211 Nigerian universities and polytechnics"** (`changelog/page.tsx`). [Count backed: 211 entries in `src/data/letterheads-ng.ts`. "Official" rests on two sources per entry, and a sample entry lists Wikipedia as one.]
- **In-app plan screens still describe renewal** (`plan/page.tsx` "Renews {date}", "Change payment method", `plan/cancel/page.tsx`, `plan/receipt/page.tsx` "Next renewal"). [Contradicted: no renewal exists. The cancel button only sets a client-side flag.]

## Verification

- **The "strict" check and the recency rule are the same thing in practice.** `verificationOf()` in `scripts/build-opportunities.mjs` marks a field "confirmed" when the value is present and dates it with `lastVerified`, so `isProvidiaVerified()` passes whenever `lastVerified` is within 21 days (131 of 131 production listings, 70 of 70 local). It is not independent evidence. True strict verification lives in the M3 evidence tables (control room "Strict verified"), which this pass could not read.
- **Legacy `trust` field** is still computed from `lastVerified` age (`scripts/build-opportunities.mjs:151`) and still drives the home page "Open right now" selection and a scoring bonus in `src/components/home/derive.ts`. It no longer renders as "Verified".

## Performance

- **The 315 KB (59 KB gzip) opportunity dataset chunk loads on every page**, including /pricing and /about, because client components import `@/data` (`HubList` calls `getOpportunity`, cards import `regionFor`). Fix by passing slim card objects to `HubList` too.
- **`/scholarships` is still about 479 KB (60 KB gzip) with 131 listings** after R0-5. The remaining cost is the 131 rendered cards.

## Data and build

- **`npm run build` rewrites tracked files** (`src/data/opportunities.ts`, `src/data/rates.json`) through `prebuild`, so a local build leaves the tree dirty.
- **The committed generated catalogue is stale, so three unit tests fail on a bare checkout and pass after a build.** Both statements in the R0 report were true. Measured in R0.1: on the base commit `05e107d` with its committed `src/data/opportunities.ts` (built for 2026-10-08), `tests/unit/m5-search-integrity.spec.ts` ("every opportunity carries permanent Provider → Programme → Cycle identity", "cycle identities are unique and one programme slug never names two programme IDs") and `tests/unit/opportunity-domain.spec.ts` ("the generated compatibility catalogue carries one stable domain identity per live listing") fail: 163 passed, 3 failed. The committed catalogue holds a listing with no `domain` identity (`demographics-planetary-health-story-prize-2026`). After the `prebuild` step regenerates the catalogue they pass: 166 of 166 on the base commit. CI always builds before it runs Playwright (`.github/workflows/ci.yml`: Build, then `npm run test:e2e`), so CI sees the regenerated catalogue. The fix is data (regenerate and commit the catalogue, or have the unit project run `scripts/build-opportunities.mjs` first), which R0.1 was told not to commit.
- **`scripts/build-opportunities.mjs` reports** `uq-graduate-research-school-scholarship-2027.json: needs 2 sources`.

## Search and structure

- **Seven pages in `/sitemap.xml` have no canonical tag**: `/check`, `/pricing`, `/about`, `/editorial`, `/privacy`, `/terms`, `/cookies` (found by `scripts/verify-sitemap.mjs`). They are not canonicalised elsewhere, but a self-canonical would be tidier.
- **Topic hub FAQPage markup**: not verified that every FAQ is visible on the page.
- **Hub heuristics.** `hubListings()` treats a listing as "own" when its eligibility list has 3 or fewer countries, which can misclassify. All hubs except the US hub still append up to 40 "open to everyone" listings.
- **Nigeria as the default viewer.** `/scholarships` ("local to Nigeria first (we couldn't detect your country, so we're showing Nigeria)"), landing country chips, pricing currency detection and `OpenNow` all default to NG when the country is unknown.
- **Landing match mockup** still uses a Nigeria-specific row ("Federal university") and a Nigerian first name.
