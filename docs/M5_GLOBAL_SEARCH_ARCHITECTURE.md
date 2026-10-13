# Milestone 5 — Global Search Architecture

Status: CLOSED

## Frozen parent

M5 starts from the closed M4 production release:

`cc38b8821118da291f2aec7afbae37f3dce0cc05`

M6 Discovery UX and M7 eligibility/priority intelligence remain outside this milestone.

## Purpose

Build Providia's durable global search and search-engine architecture on permanent Provider → Programme → Cycle identity. M5 must improve crawl/index quality without creating mass low-quality SEO pages, and must migrate annual public cycle URLs onto evergreen programme canonicals without breaking existing links.

## Permanent programme URL policy

- Immutable cycle identity remains in data/evidence.
- Public SEO identity is the permanent programme.
- Evergreen programme canonical: `/opportunities/<programme-slug>`.
- Existing `/s/<cycle-slug>` URLs remain permanent compatibility aliases and redirect to the programme canonical for non-warning listings.
- Warning/Scam Shield pages stay on their legacy `/s/...` URLs and remain noindex.
- Programme canonicals are taxonomy-neutral so an editorial correction to opportunity kind does not force another URL migration.
- A programme page resolves an open cycle first, then an announced/upcoming cycle, then the most recently closed cycle.
- Closed cycles disappear from active search but do not delete the evergreen programme page.

## Search document contract

Every cycle can project:

- permanent provider ID + slug;
- permanent programme ID + slug;
- exact cycle ID + key;
- legacy public slug/path;
- evergreen programme canonical;
- explicit opportunity kind, destination, level, field, funding and nationality facts;
- normalized searchable text;
- trust and deadline state.

Active public search deduplicates recurring cycles into one current programme result.

## Query and ranking contract

M5 normalizes explicit inputs for:

- `q` — bounded free text;
- `nationality` — applicant nationality;
- `study` — destination;
- `level`;
- `field`;
- `funding`;
- `kind`.

Ranking is deterministic and explainable:

1. exclude warning and closed programmes from active search;
2. choose one current/upcoming cycle per permanent programme;
3. apply explicit fact filters;
4. use lexical relevance for text queries;
5. break relevance ties by deadline then permanent programme ID;
6. without text search, rank by deadline then permanent programme ID.

M5 does not infer eligibility, probability, readiness or personalized priority. Those belong to M7.

## Pagination contract

M5 provides a bounded, deterministic pagination primitive for M6/API consumers without adding a new discovery UI. Page size is capped and page numbers clamp to valid ranges. Generic paginated/filter states remain noindex unless a future milestone explicitly promotes a curated route.

## Taxonomy architecture

Approved route families are explicit, not generated from arbitrary keywords:

- `/opportunities`
- `/scholarships`
- `/fellowships`
- `/grants`
- `/competitions`
- `/internships`
- `/accelerators`

Taxonomy routes are indexable only when inventory passes the M5 quality gate. Thin taxonomy pages remain usable but `noindex, follow`.

Existing curated country and topic hubs remain explicit acquisition surfaces with their existing quality/editorial gates.

## Search Surface Compiler

M5 introduces a controlled Search Surface Compiler contract:

- approved programme surfaces;
- approved taxonomy surfaces;
- curated country/topic surfaces supplied explicitly;
- explicit intent keys;
- one canonical query owner per intent cluster;
- deterministic owner priority;
- cannibalization detection when more than one indexable surface claims the same intent;
- demand observations from Search Console, internal search, zero-results, profiles, seasonality, outcomes or editorial input.

A demand signal can improve an existing owner or remain in the observation backlog. It **cannot create an indexable URL by itself**. This is the core anti-spam/demand-controlled indexing rule.

## Indexability and canonicalization

- `/scholarships` remains an indexable curated hub.
- Curated country hubs keep their inventory gate.
- Curated topic hubs remain explicit indexable surfaces with an inventory gate.
- Evergreen `/opportunities/<programme-slug>` pages own programme canonicals.
- Internal free-text search is `noindex, follow` and canonical-collapses to `/scholarships`.
- Parameterized filters/pagination are `noindex, follow` and canonical-collapse to `/scholarships`.
- Unknown query parameters do not create indexable surfaces.
- Search/filter URLs never enter sitemaps.
- Public cards, structured data, sharing and offline public links point directly to evergreen programme canonicals.

This follows the principle that page-level `noindex` must remain crawlable to be observed; robots.txt blocks only APIs/admin, not public filter pages.

## Sitemap architecture

M5 publishes logical sitemap segments:

- `core.xml` — core public pages and guides;
- `discovery.xml` — approved, indexable taxonomy/topic/country surfaces;
- `programmes-N.xml` — evergreen programme canonicals, chunked for future scale.

`/sitemap.xml` remains a compatibility aggregate. `robots.txt` advertises the segmented feeds.

## International search architecture

- Applicant nationality and study destination remain separate explicit dimensions.
- Country hubs represent geographic search intent; parameter combinations do not become automatic landing pages.
- M5 uses one global English canonical architecture.
- Locale/language variants and hreflang are intentionally deferred to M17 Global Localization Engine so fake/duplicate localized pages are not created prematurely.

## Expired and closed policy

- Closed cycles are excluded from active search results.
- Evergreen programme pages remain available using the latest relevant cycle.
- Historical annual aliases redirect to the programme canonical instead of competing in search.
- Warning listings are never promoted into programme canonicals or sitemaps.

## Security and product boundaries

M5:

- adds no Supabase migration;
- adds no browser database privileges;
- adds no M3 editorial/provenance mutation path;
- changes no M4 Control Room behavior;
- changes no Plus, Paystack, user, Vault or application state;
- does not start M6 Discovery UX;
- does not start M7 eligibility/priority intelligence;
- does not auto-publish keyword-generated pages.

## Closure record

- Frozen M4 parent: `cc38b8821118da291f2aec7afbae37f3dce0cc05`
- Accepted M5 implementation head: `fc7448e033c5ba1bcd9c560279d3485e27c4480c`
- PR: `#5 — M5: Global Search Architecture`
- Merge commit: `7fac039ea658d364905a46f5216ba0e903cc1065`
- Initial M5 release commit: `1cbbaa15ea9060dfcd4924f406cab085b7a398bd`
- Exact-head CI run: `38399280198`
- Exact-head CI result: PASS
- Typecheck: PASS
- Lint: PASS
- Production build: PASS
- Playwright validation: PASS
- Review threads: none
- M4 base rechecked unchanged immediately before merge
- No M6 or M7 implementation included

The accepted candidate passed the permanent legacy redirect, evergreen canonical, real-corpus identity/collision, annual-cycle deduplication, search indexability, segmented sitemap, Search Surface Compiler anti-spam, query ownership/cannibalization and regression gates before merge.

## Production closure hotfix

Live production acceptance of the initial M5 release found one remaining canonical-link defect: related public opportunity cards still emitted legacy `/s/<cycle-slug>` links even though those aliases permanently redirected to evergreen programme canonicals. This did not break navigation, but it introduced an unnecessary redirect hop and violated M5's direct-canonical internal-link contract.

The closure fix was isolated and accepted as PR `#6 — M5: close canonical public card gap`:

- hotfix candidate: `86680d33f943f4a32fa518e70b425a15afff35e1`;
- merge commit: `4315bb2619f74cf1cb1b33e2830d42587340f43a`;
- exact-head CI run: `38405119946`;
- typecheck: PASS;
- lint: PASS with zero errors;
- production build: PASS;
- Playwright: PASS — 288/288 tests;
- new direct-canonical related-link regression: PASS on mobile Chromium and desktop;
- existing M5 legacy redirect, evergreen canonical, robots and segmented sitemap acceptance: PASS.

Final invariant: public non-warning opportunity cards point directly to `/opportunities/<programme-slug>`. Legacy `/s/...` routes remain compatibility redirects only; warning/Scam Shield behavior remains unchanged.

This final closure document update is the M5 production release trigger. M6 and M7 remain unstarted.
