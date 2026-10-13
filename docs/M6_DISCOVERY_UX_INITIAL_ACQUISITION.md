# M6 — Discovery UX + Initial Public Acquisition Engine

Status: **IN PROGRESS**

## Frozen parent

M6 starts from the closed M5 production release:

`72dd1f60b044138847b70bbb319cedd041cea135`

Working branch:

`milestone-6-discovery-ux-initial-acquisition`

## Purpose

Turn M5's deterministic global-search architecture into a clearer public discovery experience and create the first measurable, provider-independent organic acquisition loop.

M6 does **not** implement M7 eligibility, probability, readiness, personalized priority, or opaque ranking.

## First vertical slice

### Discovery controls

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

Active filters are visible and individually removable, with a single clear-all path.

### Index safety

M5's demand-controlled indexing remains authoritative:

- `/scholarships` is the curated indexable hub;
- text search states remain `noindex, follow`;
- arbitrary filter combinations remain `noindex, follow`;
- canonical for generic search/filter states collapses to `/scholarships`;
- M6 does not add filter combinations to sitemaps;
- curated topic, country and taxonomy routes remain the controlled organic-search surfaces.

### Empty-state recovery

A zero-result search no longer dead-ends. It offers explicit routes to:

- all opportunities;
- fellowships;
- grants;
- competitions;
- the curated fully-funded topic.

### Initial public acquisition loop

M6 adds a public `Share this search` action that:

- preserves the current discovery URL and filters;
- adds `utm_source=share`, `utm_medium=organic`, `utm_campaign=discovery`;
- uses the native share sheet where available;
- falls back to clipboard copy;
- records share actions through Providia's existing first-party analytics;
- records an attributed share landing once per browser session through the same analytics pipe;
- does not affect search ranking, verification, eligibility, or publication state.

No third-party analytics platform, ad-tech identifier, persistent cross-day tracking identifier, or cold consumer email system is introduced.

## Preserved boundaries

This slice makes no change to:

- M3 provenance or strict verification semantics;
- M4 Control Room write boundaries;
- Supabase browser privileges;
- Paystack or Providia Plus;
- private user/Vault data;
- opportunity ranking for payment or sponsorship;
- M7 eligibility/priority intelligence;
- production deployment.

## Acceptance gates before M6 can close

M6 remains open until all of the following pass on an exact accepted head:

1. TypeScript typecheck.
2. Lint.
3. Production build.
4. Full Playwright regression suite.
5. M5 canonical/noindex/sitemap regression checks.
6. Mobile and desktop discovery interaction checks.
7. Accessibility regression for labels, focus, active filters and empty state.
8. Acquisition attribution review with no persistent personal identifier.
9. Scope review proving no M7 eligibility/priority work entered M6.
10. Production deployment and live smoke acceptance only after M6 is explicitly completed/approved.
