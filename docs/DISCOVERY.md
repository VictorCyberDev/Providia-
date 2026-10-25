# Discovery: canonical entities, sitemaps, feeds, public API (M11 + M26)

Goal: a machine can find a Providia entity, tell what it represents, understand its main relationships, locate its provenance and judge its freshness. Everything below is derived from one pure model, so the surfaces cannot disagree.

Code: `src/lib/discovery/`. Entry points: `entities.ts` (model), `source.ts` (server loader), `urls.ts` (URL scheme), `flags.ts` (what is live).

## 1. Canonical entities

`buildEntityIndex(source, { isLive })` turns the real catalogues into `DiscoveryEntity` records:

| field | meaning |
| --- | --- |
| `id` | stable, never reused: `<type>:<key>` (for example `skill:ai.rag-pipelines`) |
| `canonicalUrl` | the one page that represents it |
| `hasOwnPage` | false for cycles and change records, which canonicalise to their programme page |
| `title`, `summary` | what the page says |
| `updatedAt`, `updatedBasis` | a date the source recorded and what it measures. Never build time. `null` when unknown |
| `provenance` | basis, one-sentence statement, source URLs (official first) and, for opportunities, the per-field check status and date |
| `relationships` | typed edges to other live entities (`programme`, `provider`, `requiresSkill`, `taughtBy`, `partOfPath`, ...) |
| `attributes` | type-specific facts; unknown is `null`, never guessed |

Types and canonical URLs (this is the contract other workstreams build pages against):

| type | URL | source |
| --- | --- | --- |
| programme | `/opportunities/<programme-slug>` | opportunity catalogue, one per programme (current cycle) |
| opportunity | same as its programme | one per cycle |
| change | same as its programme | re-checks that recorded a changed field |
| provider | `/providers/<provider-slug>` | derived from the organiser named on listings |
| career | `/careers/<role-id>` | `src/domain/career/registry.ts` |
| skill | `/skills/<skill-id>` (verbatim, `ai.rag-pipelines`) | registry |
| competency | `/skills/competencies/<competency-id>` | registry |
| course | `/learn/<course-slug>` | `content/courses` (authored files only) |
| path | `/learn/paths/<path-id>` | `content/paths` |
| guide | `/guides/<slug>` | `src/content/guides.ts` |

Rules enforced and tested: listings with `trust: "warning"` are never published; relationships only point at live, existing entities; keys that are not slug-safe cannot become URLs; output order is deterministic.

## 2. What is live

`DISCOVERY_ENTITIES` decides which types appear in sitemaps, feeds, the API and relationships. Default: `opportunity, programme, change, guide` (pages that exist today). Forms: `all`, `course,path`, `+course,+path` (default plus), `-guide`. Unknown tokens are ignored. When a workstream ships its pages, add its type here; nothing else changes.

## 3. Sitemaps

- `/sitemap.xml` stays the single advertised flat sitemap (R0 behaviour and tests unchanged). Live entity URLs it does not already list are appended; with default flags nothing is appended.
- `/sitemaps/entities/index.xml` is a sitemap index over `/sitemaps/entities/<type>-<n>.xml`, 10,000 URLs per chunk. Only live types, only entities with their own page.
- `lastmod` is the entity's recorded `updatedAt`; omitted when unknown. The index `lastmod` is the newest in its chunk. One URL per canonical entity: no facets, filters or combinations.
- `DISCOVERY_LIST_ENTITY_INDEX=1` also lists the index in robots.txt. Off by default so robots keeps exactly one sitemap line (R0 test).

## 4. Crawler policy (`crawlers.ts`, `robots.ts`)

Four separate permissions, decided separately. Only publicly documented user agents are named; sources are in the file header.

1. Search indexing: `*` (Googlebot, Bingbot, Applebot and the rest). Allowed. Blocked: `/api/` (except `/api/public/`) and `/admin`.
2. AI search and answer engines: `OAI-SearchBot`, `Claude-SearchBot`, `PerplexityBot`. Allowed.
3. User-triggered agents: `ChatGPT-User`, `Claude-User`, `Perplexity-User`. Allowed.
4. Training: `GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`. Owner decision via `DISCOVERY_AI_TRAINING=allow|disallow`, default `disallow`. `Google-Extended` and `Applebot-Extended` are control tokens and do not affect search ranking or indexing.

A named group replaces `*` for that agent, so every group repeats the path rules. robots.txt is advisory, not a security control.

## 5. JSON-LD (`jsonld.ts`)

`jsonLdFor(entity, index)` returns schema.org markup that restates only what the record says, or `null`. Use `serializeJsonLd` for the script body (it cannot break out of the tag).

Emitted: `WebPage` (programme, provider, career, path with an ordered `ItemList`), `Article` (guide), `Occupation` inside a `WebPage` (career), `DefinedTerm` (skill, competency), `Course` (course; only with name, description and Providia as provider, no offers or instances).
Never emitted: ratings, reviews, offers or prices, accreditation, credentials, salary or employment outcomes, funder or sponsor claims, FAQ markup. `validateJsonLd` checks this and is used by the tests.

## 6. Feeds

`/feeds/<slug>.json` (JSON Feed 1.1) and, for the dated opportunity feeds, `/feeds/<slug>.atom`:
`new-opportunities` (verified listings re-checked in the last 14 days), `changed-opportunities` (changed fields in the last 60 days), `closing-soon` (open, deadline within 14 days), `careers`, `skills`, `courses`, `learning-paths`. A feed exists only when its types are live. Item dates are recorded `updatedAt`; no publication date is invented.

## 7. Public read API: `/api/public/v1`

Collections: `opportunities`, `programmes`, `providers`, `careers` (alias `roles`), `skills`, `competencies`, `courses`, `learning-paths`, `guides`, `changes`. `GET /api/public/v1/<collection>?page=&page_size=&updated_since=` and `GET /api/public/v1/<collection>/<key>`. Stable id order, `page_size` up to 100, `meta` and `links` for paging, `updated_since` excludes records whose date is unknown. Errors are `application/problem+json`. Responses are CORS-open, ETag-aware and CDN-cacheable. Collections that are not live answer 404. No authentication, no private data (it serialises the same public records as the sitemaps).

OpenAPI 3: `/api/public/v1/openapi.json`, generated from the same table and limited to live collections.

Rate limit: 120 requests per minute per client, fixed window, in memory. This is best effort per server instance (serverless instances do not share it); the CDN or Vercel firewall is the hard limit. Headers: `X-RateLimit-*`, `Retry-After` on 429.

## 8. IndexNow

`indexnow.ts`: `submitIndexNow` posts to `https://api.indexnow.org/IndexNow`. Participating engines include Bing, Yandex, Naver, Seznam and Yep. It does not notify Google, which discovers Providia through the sitemap. Submission is a hint, not a promise of indexing.

- Only live, page-owning entities; a URL is sent only when its content hash (text, recorded dates, attributes, relationships) differs from the last hash recorded as successfully submitted. A repeat run sends nothing.
- A hash is recorded only after a 200/202, so a failed batch is retried next run. Batches of at most 10,000 URLs.
- Refuses to run without a valid `INDEXNOW_KEY` or on a non-public host.
- Ledger: `public.discovery_indexnow_submissions` (migration 0085; server only, RLS on, no client access).
- Routes: `POST /api/indexnow` (CRON_SECRET bearer, else 404) and `GET /api/indexnow/key/<key>` (served at `/<key>.txt` by a rewrite, see `docs/integration/discovery.md`).

## 9. Semantic internal links

`relatedLinks(entity, siteUrl)` returns grouped `{ href, text }` links from the relationship records. Pages render each group as a `<nav aria-label>` with `<h2>` and `<ul><li><a>` so relationships are crawlable HTML, not only JSON-LD.

## 10. Tests

- `tests/unit/discovery-entities.spec.ts`: flags, URL scheme, entity invariants, relationships, real catalogue consistency.
- `tests/unit/discovery-surfaces.spec.ts`: JSON-LD validity and claims, sitemaps, robots, feeds, OpenAPI.
- `tests/unit/discovery-api.spec.ts`: API, rate limiting, IndexNow.
- `tests/unit/discovery-routes.spec.ts`: the real route handlers.
- `tests/discovery-qa.spec.ts`: crawler-view QA against a running server (indexability, canonicals, metadata, structured data, internal links, duplicate and thin pages).
- `tests/sql/discovery_indexnow.sql`: ledger access and constraints.

## Not covered

No pages are built here (other workstreams own them). A per-instance rate limiter is not a distributed one. Courses and paths appear only after authors add `content/courses/*.json` and `content/paths/*.json`; the career registry is currently empty, so careers, skills and competencies are empty until it is filled.
