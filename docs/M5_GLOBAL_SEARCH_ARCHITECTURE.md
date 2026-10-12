# Milestone 5 — Global Search Architecture

Status: IN PROGRESS

## Frozen parent

M5 starts from the closed M4 production release:

`cc38b8821118da291f2aec7afbae37f3dce0cc05`

M6 Discovery UX and M7 eligibility/priority intelligence are outside this milestone.

## Purpose

Build one deterministic, global search/indexing contract over Providia's permanent Provider → Programme → Cycle identity without breaking existing public opportunity URLs or creating low-quality programmatic SEO surfaces.

## Search document identity

Every searchable opportunity projects:

- permanent provider ID + slug;
- permanent programme ID + slug;
- exact cycle ID + key;
- legacy public slug;
- current public canonical `/s/<legacy-slug>`;
- explicit opportunity kind, destination, level, field, funding and nationality facts;
- normalized searchable text;
- trust and deadline state.

The permanent graph is search identity. The legacy slug remains the public compatibility canonical during M5.

## Query contract

M5 accepts normalized explicit search inputs for:

- `q` — bounded free text;
- `nationality` — ISO alpha-2 applicant nationality;
- `study` — ISO alpha-2 destination;
- `level` — canonical education level;
- `field` — canonical study field;
- `funding` — canonical funding type;
- `kind` — canonical opportunity-domain kind.

Invalid values normalize to no filter. Query order does not influence results.

## Ranking contract

Ranking is deterministic and explainable:

1. exclude warning listings and closed cycles from active search;
2. apply explicit fact filters;
3. for text queries, use lexical relevance across title, short title, provider, destination, field, kind and summary;
4. break relevance ties by deadline, then permanent cycle ID;
5. without text search, rank by deadline, then permanent cycle ID.

M5 does **not** infer user eligibility, application probability or personalized priority. Those belong to M7.

## Facet contract

Search results expose deterministic counts for:

- destination;
- level;
- field;
- funding;
- opportunity kind.

The architecture can support M6 controls without M5 introducing a new discovery UI.

## Indexability contract

Demand-controlled indexing is mandatory:

- `/scholarships` remains an indexable curated hub;
- curated `/scholarships/<country>` hubs keep their existing quality gate;
- curated `/scholarships/for/<topic>` hubs remain explicit index surfaces;
- `/s/<legacy-slug>` remains the current opportunity canonical;
- internal free-text search is `noindex, follow` and canonical-collapses to `/scholarships`;
- parameterized facet combinations are `noindex, follow` and canonical-collapse to `/scholarships`;
- unknown query parameters do not create new indexable surfaces;
- sitemap membership remains explicit, not generated from arbitrary filter combinations.

## Security and data boundaries

This first M5 slice:

- adds no Supabase migration;
- adds no browser database privileges;
- adds no M3 mutation path;
- changes no M4 Control Room behavior;
- changes no Plus, Paystack, user, Vault or application state;
- does not start M6 or M7.

## Acceptance gates

M5 cannot close until the final candidate passes:

- exact-head typecheck;
- lint;
- production build;
- unit and Playwright regression suite;
- canonical/sitemap/robots regression review;
- adversarial ranking and indexability review;
- legacy `/s/...` URL preservation checks;
- scope review proving no M6/M7 implementation slipped in.
