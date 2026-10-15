# Backlog

Out-of-scope findings from R0. Each entry is: what, where, why. None of these were changed in R0.

## Payments and terms

- **Terms and Refund Policy describe behaviour the code does not have.** `src/components/web/legal-content.ts` (Terms "It renews automatically each month until you cancel"; Refunds "If a renewal fails, we'll try again... 3-day grace period"). Checkout is a one-off prepaid payment of 1, 3 or 12 months (`src/lib/paystack.ts`, `src/app/app/plan/checkout/page.tsx` says "Plus doesn't renew automatically", and the receipt email says the same). There is no subscription, renewal or grace-period code. /pricing states only what the code does. The legal text needs an owner or lawyer decision.
- **In-app plan screens use renewal wording.** `src/app/app/plan/page.tsx` shows "Renews {date}" and "Plus will renew as normal"; `src/app/app/plan/cancel/page.tsx` records the cancellation in client state only. Same cause as above.
- **Test keys no longer open checkout.** R0-8a makes `PAYSTACK_ON()` require `sk_live_`. Local development cannot exercise checkout with a `sk_test_` key. If that is needed, add an explicit non-production flag rather than loosening the gate.
- **Trial length is hard-coded in several places** (SQL migration 0017, Terms, trial toast text). Only /pricing reads `PLUS.trialDays`.
- **Plus feature lists exist twice** (`src/components/web/PricingView.tsx` and `src/components/plan/pricing.ts`) and their claims ("Unlimited...", "No ads") were not checked against code.

## Claims about freshness

- **"Checked every day" and "updated today" are not true of the check dates shown.** Listings currently show "Checked 18 days ago" and "Checked 19 days ago". Affected copy: home page and site title ("checked daily"), `src/components/web/legal-content.ts` (Editorial Policy "Every day we search... and re-check existing ones", summary "Checked every day"), topic hub descriptions and intros (`src/components/web/topics.ts`), country hub line "updated today" (all hubs except the US hub), `src/app/(web)/changelog/page.tsx`, `src/components/web/HubList.tsx` ("New listings are added every day").
- **"Hundreds of pages read daily."** `src/components/landing/ScrollStory.tsx` scene title. No code or data backs the number.
- **Scheduled jobs are not verified.** `src/app/api/cron/[job]/route.ts` documents a daily job, but nothing here shows it is scheduled in production.

## Verification

- **The "strict" check and the recency rule are the same thing in practice.** `verificationOf()` in `scripts/build-opportunities.mjs` marks a field "confirmed" when the value is present and dates it with `lastVerified`, so `isProvidiaVerified()` passes whenever `lastVerified` is within 21 days (131 of 131 production listings, 70 of 70 local). It is not independent evidence. True strict verification lives in the M3 evidence tables (control room "Strict verified"), which this pass could not read.
- **Legacy `trust` field** is still computed from `lastVerified` age (`scripts/build-opportunities.mjs:151`) and still drives the home page "Open right now" selection and a scoring bonus in `src/components/home/derive.ts`. It no longer renders as "Verified".
- **Hidden percentage hook.** `WhyPanel` renders a hidden `data-testid="why-match"` span using the legacy `matchLabel()` ("NN% match"), and `tests/flows.spec.ts` asserts on it. Remove both together.

## Performance

- **The 315 KB (59 KB gzip) opportunity dataset chunk loads on every page**, including /pricing and /about, because client components import `@/data` (`HubList` calls `getOpportunity`, cards import `regionFor`). Fix by passing slim card objects to `HubList` too.
- **`/scholarships` is still about 479 KB (60 KB gzip) with 131 listings** after R0-5. The remaining cost is the 131 rendered cards.

## Data and build

- **`npm run build` rewrites tracked files** (`src/data/opportunities.ts`, `src/data/rates.json`) through `prebuild`, so a local build leaves the tree dirty.
- **The committed generated catalogue is stale** (built for 2026-10-08). Three unit tests (`m5-search-integrity` x2, `opportunity-domain`) fail against it and pass once `prebuild` has regenerated the catalogue.
- **`scripts/build-opportunities.mjs` reports** `uq-graduate-research-school-scholarship-2027.json: needs 2 sources`.

## Search and structure

- **Seven pages in `/sitemap.xml` have no canonical tag**: `/check`, `/pricing`, `/about`, `/editorial`, `/privacy`, `/terms`, `/cookies` (found by `scripts/verify-sitemap.mjs`). They are not canonicalised elsewhere, but a self-canonical would be tidier.
- **Topic hub FAQPage markup**: not verified that every FAQ is visible on the page.
- **Hub heuristics.** `hubListings()` treats a listing as "own" when its eligibility list has 3 or fewer countries, which can misclassify. All hubs except the US hub still append up to 40 "open to everyone" listings.
- **Nigeria as the default viewer.** `/scholarships` ("local to Nigeria first (we couldn't detect your country, so we're showing Nigeria)"), landing country chips, pricing currency detection and `OpenNow` all default to NG when the country is unknown.
- **Landing match mockup** still uses a Nigeria-specific row ("Federal university") and a Nigerian first name.
