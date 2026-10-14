# M6 — Discovery UX + Initial Public Acquisition Engine

Status: **CLOSED**

## Frozen parent

M6 started from the closed M5 production release:

`72dd1f60b044138847b70bbb319cedd041cea135`

Implementation branch:

`milestone-6-discovery-ux-initial-acquisition`

## Purpose

Turn M5's deterministic global-search architecture into a clearer public discovery experience and create the first measurable, provider-independent organic acquisition loop.

M6 does **not** implement M7 eligibility, probability, readiness, personalized priority, or opaque ranking.

## Delivered discovery controls

The public `/scholarships` surface now exposes search contracts that already existed in M5:

- text query;
- nationality;
- study destination;
- study level;
- field;
- funding type;
- opportunity type.

The ranking contract remains M5-owned:

- text query → deterministic lexical relevance;
- no text query → nearest deadline first;
- geography grouping remains Local / Africa / Global;
- filters do not infer whether a user personally qualifies.

Active filters are visible and individually removable, with a single clear-all path. Filter naming is intentionally distinct from control labels so assistive-technology and automation targets remain unambiguous.

## Index safety

M5's demand-controlled indexing remains authoritative:

- `/scholarships` is the curated indexable hub;
- text search states remain `noindex, follow`;
- arbitrary filter combinations remain `noindex, follow`;
- canonical for generic search/filter states collapses to `/scholarships`;
- M6 does not add filter combinations to sitemaps;
- curated topic, country and taxonomy routes remain the controlled organic-search surfaces.

## Empty-state recovery

A zero-result search no longer dead-ends. It offers explicit routes to:

- all opportunities;
- fellowships;
- grants;
- competitions;
- the curated fully-funded topic.

## Initial public acquisition loop

M6 adds a public `Share this search` action that:

- preserves only supported discovery state;
- strips unrelated/unknown query parameters from the shared URL;
- adds `utm_source=share`, `utm_medium=organic`, `utm_campaign=discovery`;
- uses the native share sheet where available;
- falls back to clipboard copy;
- records share actions through Providia's existing first-party analytics;
- records an attributed share landing once per browser session through the same analytics pipe;
- does not affect search ranking, verification, eligibility, or publication state.

No third-party analytics platform, ad-tech identifier, persistent cross-day tracking identifier, or cold consumer email system is introduced.

## Mobile and accessibility hardening

Closure acceptance specifically covers:

- 390×844 mobile discovery controls;
- the real cookie-consent interaction before acquisition actions;
- sticky-header-safe pointer interaction for the share action;
- explicit accessible names for search/facet controls;
- distinct active-filter removal names;
- mobile and desktop share behavior;
- empty-state recovery and reset paths.

## Preserved boundaries

M6 makes no change to:

- M3 provenance or strict verification semantics;
- M4 Control Room write boundaries;
- Supabase browser privileges;
- Paystack or Providia Plus;
- private user/Vault data;
- opportunity ranking for payment or sponsorship;
- M7 eligibility/priority intelligence;
- M5 sitemap/canonical ownership rules.

## Closure record

- Frozen M5 parent: `72dd1f60b044138847b70bbb319cedd041cea135`
- Accepted M6 implementation head: `a718eadba78e2c70c024b0569838e62a402fad02`
- PR: `#7 — M6: Discovery UX + initial public acquisition`
- Merge commit: `b11bf4879f6a7778dd45c8a655499f3e2c83eea6`
- Exact-head pull-request CI run: `38540900577`
- Exact-head push CI run: `38540896229`
- Typecheck: PASS
- Lint: PASS with zero errors; pre-existing warnings only
- Production build: PASS
- Production-start smoke: PASS
- Full Playwright/unit validation: PASS — **298/298 tests**
- M5 evergreen redirect/canonical/sitemap regressions: PASS on mobile and desktop
- M5 search indexability/canonical-collapse regressions: PASS on mobile and desktop
- M6 discovery/facet/remove/reset/empty-state/share/mobile regressions: PASS on mobile and desktop
- Mobile share acceptance: PASS after bounded consent handling and sticky-header-safe viewport positioning
- PR scope: exactly four M6 files changed against M5; branch was 10 commits ahead and 0 behind at acceptance
- PR review threads: no unresolved human review threads; Vercel preview builds were intentionally skipped by the repository deploy gate
- M7: NOT STARTED

The accepted M6 candidate is limited to public discovery UX, organic share acquisition and regression coverage. It does not introduce eligibility scoring, readiness/probability claims, paid ranking, database migrations, browser data privileges or a new analytics vendor.

This closure update is the approved M6 production release trigger. Production acceptance is verified against the exact release commit after deployment; any production-only defect must reopen M6 or be fixed by a bounded M6 closure hotfix before M7 starts.
