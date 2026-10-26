# Discovery: canonical entities, sitemaps, feeds, public API (M11 + M26)

Goal: a machine can find a Providia entity, tell what it represents, understand its main relationships, locate its provenance and judge its freshness. Everything below is derived from one pure model, so the surfaces cannot disagree.

Code: `src/lib/discovery/`. Entry points: `entities.ts` (model), `source.ts` (synchronous loader used by the entity pages), `public-index.ts` (async index used by every machine surface), `urls.ts` (URL scheme), `flags.ts` (what is live). Sitemap architecture: `docs/SITEMAP-ARCHITECTURE.md`.

## 1. Canonical entities

`buildEntityIndex(source, { isLive })` turns the real catalogues into `DiscoveryEntity` records:

| field | meaning |
| --- | --- |
| `id` | stable, never reused: `<type>:<key>` (for example `skill:ai.rag-pipelines`) |
| `canonicalUrl` | the one page that represents it |
| `hasOwnPage` | false for cycles and change records, which canonicalise to their programme page |
| `indexable` | true when that page asks to be indexed. False for a page that renders but is `noindex` (thin-page rule, a no-news edition, today's edition). Machine listings (sitemaps, feeds, IndexNow) use only indexable entities; the API still serves what has a page |
| `title`, `summary` | what the page says |
| `updatedAt`, `updatedBasis` | a date the source recorded and what it measures. Never build time or the deployment date. `null` when unknown |
| `provenance` | basis, one-sentence statement, source URLs (official first) and, for opportunities, the per-field check status and date |
| `relationships` | typed edges to other live entities (`programme`, `provider`, `requiresSkill`, `taughtBy`, `partOfPath`, `course`, ...) |
| `attributes` | type-specific facts; unknown is `null`, never guessed |

Types and canonical URLs (the contract pages are built against):

| type | URL | source | `updatedAt` is |
| --- | --- | --- | --- |
| programme | `/opportunities/<programme-slug>` | opportunity catalogue, one per programme (current cycle) | the date the current cycle was last checked against the official page |
| opportunity | same as its programme | one per cycle | the date that cycle was last checked |
| change | same as its programme | re-checks that recorded a changed field | the date the change was recorded |
| career | `/careers/<role-id>` | `src/domain/career/registry.ts` | the framework review date |
| skill | `/skills/<skill-id>` (verbatim, `ai.rag-pipelines`) | registry | the framework review date |
| competency | `/skills/competencies/<id>` | registry | the framework review date |
| course | `/learn/<course-slug>` | `content/courses` (authored, schema-valid files only) | the course `lastReviewed` |
| lesson | `/learn/<course>/<lesson-id>`, key `<course>.<lesson>` | the lessons of each authored course (thin projection: id, title, minutes, module, a content fingerprint) | the `lastReviewed` of its course (lessons carry no date of their own; `updatedBasis` says so) |
| path | `/learn/paths/<path-id>` | `content/paths` | the latest `lastReviewed` among the published courses it sequences; `null` when none is published |
| guide | `/guides/<slug>` | `src/content/guides.ts` | the guide's `updated` date |
| newsroom | `/newsroom/<slug>` | newsroom items (database, else live compile) | the newest fact date in the item; else the edition date it was compiled for; else `null` |
| edition | `/today/<yyyy-mm-dd>` | stored editions (database, else today's live compile) | the day the edition was compiled and stored |
| hub | `/learn`, `/learn/paths`, `/careers`, `/skills`, `/newsroom`, `/today`, `/partners`, `/partners/widgets` | generated from the catalogues they list | newest date among what they list; `null` for `/partners*` |
| provider | `/providers/<provider-slug>` | derived from the organiser named on listings | **not built, never live** (see section 2) |

Rules enforced and tested: listings with `trust: "warning"` are never published; relationships only point at live, existing entities; keys that are not slug-safe cannot become URLs; output order is deterministic; a `missing` page verdict drops the entity (and every relationship to it).

`/skills/competencies` (the index) permanently redirects to `/skills`, and `/competencies/<id>` permanently redirects to the canonical competency URL, so neither is a hub nor listed anywhere.

### Two indexes

- `getEntityIndex()` (`source.ts`, synchronous, memoised) is what the entity pages call (`liveEntity`, `liveKeys`). It has the curriculum, framework, opportunities and lessons, but no newsroom, editions, hubs or page verdicts.
- `getPublicIndex()` (`public-index.ts`, async, memoised ten minutes) adds newsroom items, archived editions and hub pages (from `dynamic-source.ts`) and the page verdicts of the graph pages (`verdicts.ts`). The sitemap index, entity sitemaps, feeds, the public API and IndexNow use it. If the verdicts cannot be computed (graph inputs not in the runtime) nothing is dropped and see `docs/integration/discovery2.md` for the tracing entries that prevent it.

`dynamic-source.ts` reads the newsroom through a thin projection (three batched queries: assets, published versions, fact dates; no content blocks, no per-item round trips) with the same filters as the page loaders (active asset, published version), falling back to the live compile exactly as the pages do.

## 2. What is live, and the safety rule

A type is live only when its page is built. `flags.ts` keeps `BUILT_PAGE_ROUTES` (type to route file). `DEFAULT_LIVE` is every built type: `opportunity, programme, change, guide, course, lesson, path, career, skill, competency, newsroom, edition, hub`. Tests check that each route file exists and that no unbuilt type has a route, so the registry cannot drift. `provider` has no page (`/providers/<slug>` does not exist), so it is not live and the provider API collection is unpublished (404 problem+json).

`DISCOVERY_ENTITIES` can narrow the set and cannot widen it past built pages: `all` means every built type, `course,path` exactly those, `+course` additive, `-guide` subtractive (an emergency off-switch for one type). A valid type with no page named in the variable is reported in `parseLiveEntities().unbuilt` and ignored. Unknown tokens are ignored.

A second rule applies per page: an entity is listed only if its page renders and asks to be indexed. Career, skill, competency and path pages answer 404 below the thin-page minimum and `noindex` below the indexing minimum (`docs/GRAPH_PAGES.md`); `verdicts.ts` asks the same rule, so such pages are absent from the sitemaps, feeds and IndexNow, and absent from the entity index entirely when they would 404.

## 3. Sitemaps

`/sitemap.xml` is a sitemap index over the core, discovery and programme files and one paginated sitemap per live entity type, 10,000 URLs per file. Full description, `lastmod` rules and the scale numbers: `docs/SITEMAP-ARCHITECTURE.md`.

## 4. Crawler policy (`crawlers.ts`, `robots.ts`)

Four separate permissions, decided separately. Only publicly documented user agents are named. A named group replaces `*` for that agent, so every group repeats the path rules. robots.txt is advisory, not a security control.

| token | operator and purpose | policy | documentation |
| --- | --- | --- | --- |
| `Googlebot` | Google Search crawler | allowed (named explicitly) | developers.google.com/search/docs/crawling-indexing/overview-google-crawlers |
| `Bingbot` | Microsoft Bing crawler | allowed (named explicitly) | bing.com/webmasters/help/which-crawlers-does-bing-use-8c184ec0 |
| `Applebot` | Apple search crawler (Siri, Spotlight) | allowed (falls under `*`, not named) | support.apple.com/en-us/119829 |
| `OAI-SearchBot` | OpenAI: lists and links sites in ChatGPT search results; not used for model training | allowed | platform.openai.com/docs/bots |
| `ChatGPT-User` | OpenAI: fetches a page when a person asks ChatGPT or a custom GPT | allowed | platform.openai.com/docs/bots |
| `Claude-SearchBot` | Anthropic: indexes content to improve the quality of Claude search answers | allowed | Anthropic crawler documentation, support.claude.com ("Does Anthropic crawl data from the web, and how can site owners block the crawler?") |
| `Claude-User` | Anthropic: fetches a page when a person asks Claude | allowed | same Anthropic page |
| `PerplexityBot` | Perplexity: surfaces and links sites in its answers; not used for foundation-model training | allowed | docs.perplexity.ai/guides/bots |
| `Perplexity-User` | Perplexity: fetches a page when a person asks (beyond the twelve tokens in the brief, named because Perplexity documents it next to `PerplexityBot`) | allowed | docs.perplexity.ai/guides/bots |
| `GPTBot` | OpenAI: collects content that may be used to train generative models | **training**, owner flag | platform.openai.com/docs/bots |
| `ClaudeBot` | Anthropic: collects web content that may contribute to training | **training**, owner flag | same Anthropic page |
| `Google-Extended` | a robots.txt control token (not a separate crawler): controls whether Googlebot-fetched content is used for Gemini training and grounding; no effect on Search inclusion or ranking | **training**, owner flag | developers.google.com/search/docs/crawling-indexing/overview-google-crawlers |
| `Applebot-Extended` | a control token: controls whether Applebot-crawled content is used to train Apple's foundation models; Applebot itself continues | **training**, owner flag | support.apple.com/en-us/119829 |
| `CCBot` | Common Crawl: open web corpus widely used for model training | **training**, owner flag | commoncrawl.org/ccbot |

Training tokens follow `DISCOVERY_AI_TRAINING=allow|disallow` (default `disallow`, the owner decision): `disallow` writes `Disallow: /` for the five; `allow` gives them the same rules as everyone else. The flag changes nothing for any other group (tested).

Honesty about the check: the tokens, purposes and documentation URLs above are what the operators publish as known when this was written. An attempt to re-fetch the documentation pages during this workstream could not run (the web-fetch tool was out of credits), so nothing here was re-read live. No token is guessed or invented; before changing `crawlers.ts` or this table re-read the operator pages, since operators add and rename agents. Search engines are never inside a training block (tested), and `Google-Extended`/`Applebot-Extended` are placed with the training group because blocking them does not remove the site from search.

## 5. Structured data

`jsonLdFor(entity, index)` (`jsonld.ts`) returns schema.org markup that restates only what the record says, or `null`; `serializeJsonLd` makes the script body safe. Pages that emit their own JSON-LD (programme, guide, lesson, course, newsroom, today, partners, index pages) are audited by the same rules.

Emitted by the entity builder: `WebPage` (programme, provider, career, path with an ordered `ItemList` whose positions are consecutive over the steps that are listed), `Article` (guide), `Occupation` inside a `WebPage` (career), `DefinedTerm` (skill, competency), `Course` (course; only with name, description and Providia as provider, no offers or instances, `timeRequired` from the same hours the page shows).
Never emitted: ratings, reviews, offers or prices, accreditation, credentials, salary or employment outcomes, funder or sponsor claims.

### The validator (`jsonld-validate.ts`)

`validateStructuredData(html, { url, siteUrl, expectBreadcrumb, expectJsonLd })` takes the HTML a crawler receives and reports problems. It checks: every block parses as JSON and declares `https://schema.org`; types are in an allow-list of truthful schema.org types (`WebPage, AboutPage, CollectionPage, Article, Course, LearningResource, BreadcrumbList, ItemList, Occupation, DefinedTerm, Organization, WebSite, Thing, SearchAction, MonetaryGrant, FAQPage, Question, Answer`); none of the forbidden claim keys appear (the one exception: an organiser as `funder` of its own `MonetaryGrant`, only when its name is visible on the page); no empty values; URLs absolute; dates ISO and not in the future; `timeRequired` a valid non-zero duration; a Course has name, description and a named provider and carries no instances or offers; an Article has a headline of at most 110 characters; `ItemList` positions increase and `numberOfItems` is not smaller than the list; `BreadcrumbList` has consecutive positions, visible crumb names, absolute on-site URLs, and its last crumb is the page itself; entity names, list items, `teaches` entries and FAQ questions and answers are visible text on the page.
Unit-tested without a server in `tests/unit/discovery-jsonld.spec.ts`; run over every page type in `tests/discovery-qa.spec.ts`.

### Audit result (production build, this workstream)

42 pages across 14 page types, 220 unique internal links. Fixed in owned code: path `ItemList` positions skipped when a step's course is not published (now consecutive); the course page rounded `timeRequired` while the page shows the exact hours. Reported, not fixed (files owned by other workstreams, exact changes in `docs/integration/discovery2.md`): the programme page's `BreadcrumbList` (Opportunities, category, programme) differs from the visible breadcrumb (Scholarships, country, programme) and its `MonetaryGrant.funder` names an organiser string that is not on the page in that form; the home and scholarships meta descriptions are too long and the about and terms descriptions too short; the About page's `AboutPage.name` is not a visible heading; newsroom item pages show a breadcrumb but emit no `BreadcrumbList`. These are listed with owners in `KNOWN_FINDINGS` in the QA spec, which fails if one stops reproducing.

## 6. Feeds

`/feeds/<slug>.json` (JSON Feed 1.1) and `/feeds/<slug>.atom` (Atom 1.0) for every feed: `new-opportunities` (checked listings re-verified in the last 14 days), `changed-opportunities` (changed fields in the last 60 days), `closing-soon` (open, deadline within 14 days), `careers`, `skills`, `courses` (newest review first), `learning-paths`, `newsroom`. A feed exists only when its types are live. Item dates are recorded `updatedAt`; no publication date is invented. Atom requires a date on every entry, so an undated item stays in the JSON file (without `date_modified`) and is left out of Atom; the Atom feed `<updated>` is the newest entry date. Both formats carry `Providia` as author. Only indexable entities are selected. `/newsroom/feed.xml` (Atom, owned by the Today workstream) is separate and unchanged.

## 7. Public read API: `/api/public/v1`

Collections: `opportunities`, `programmes`, `providers` (unpublished: no page), `careers` (alias `roles`), `skills`, `competencies`, `courses`, `lessons`, `learning-paths`, `guides`, `changes`, `newsroom`, `today` (editions, key = date). `GET /api/public/v1/<collection>?page=&page_size=&updated_since=` and `GET /api/public/v1/<collection>/<key>`; ids: lessons `<course>.<lesson>`, today `YYYY-MM-DD`, skills verbatim. Stable id order, `page_size` up to 100, `meta` and `links` for paging, `updated_since` excludes records whose date is unknown. Every record has `has_own_page` and `indexable`. Errors are `application/problem+json`. Responses are CORS-open, ETag-aware (304) and CDN-cacheable. Collections that are not live answer 404. No authentication, no private data. `src/proxy.ts` adds `X-Robots-Tag: noindex` to every `/api/*` path; that keeps JSON out of search results and does not affect fetching by agents.

OpenAPI 3.0.3: `/api/public/v1/openapi.json`, generated from the same table, limited to live collections. `openapi-check.ts` is a dependency-free structural validator (version, info, servers, path templates against declared path parameters, unique operationIds, response descriptions, parameter shape, resolvable `$ref`s, known schema types, `required` naming declared properties). Tests validate the generated document, show the validator catches each fault, enumerate `src/app/api/public/v1/**/route.ts` against the documented paths, and call every documented list path.

Rate limit: 120 requests per minute per client, fixed window, in memory (best effort per instance; the CDN or Vercel firewall is the hard limit). Headers: `X-RateLimit-*`, `Retry-After` on 429.

## 8. IndexNow

`indexnow.ts`: `submitIndexNow` posts to `https://api.indexnow.org/IndexNow`. Participating engines include Bing, Yandex, Naver, Seznam and Yep. It does not notify Google, which discovers Providia through the sitemap index. Submission is a hint, not a promise of indexing.

- Only live, page-owning, indexable entities, which now includes courses, lessons, learning paths, careers, skills, competencies, newsroom items, archived editions and index pages. A URL is sent only when its content hash differs from the last hash recorded as successfully submitted. The hash covers title, summary, `updatedAt`, `indexable`, attributes (a course `version`, `lessonCount`, and an opaque `contentFingerprint` of the authored course or lesson, so an edited lesson with no review-date bump is still detected) and relationships (a path gaining a step). It never contains an evaluation timestamp. A repeat run sends nothing.
- A hash is recorded only after a 200/202, so a failed batch is retried next run. Batches of at most 10,000 URLs.
- Refuses to run without a valid `INDEXNOW_KEY` or on a non-public host.
- Ledger: `public.discovery_indexnow_submissions` (migration 0085; server only). Routes: `POST /api/indexnow` (CRON_SECRET bearer, else 404; `/api/cron/indexnow` re-exports it) and `GET /api/indexnow/key/<key>` (served at `/<key>.txt` by a rewrite).

## 9. Semantic internal links

`relatedLinks(entity, siteUrl)` returns grouped `{ href, text }` links from the relationship records. Pages render each group as a `<nav aria-label>` with `<h2>` and `<ul><li><a>` so relationships are crawlable HTML, not only JSON-LD.

## 10. Performance

Sitemaps, feeds, the API and IndexNow never load lesson bodies as data they keep: `source.ts` projects each course to ids, titles, minutes and a 16-hex fingerprint and drops the body (`loadCourses()` is the same validated, memoised loader the pages use, so it is not an extra cost on an instance that has served a page). Newsroom reads are the thin projection above.

Measured here (Node, unit-test process, synthetic 200 courses x 12 lessons built from the real `ai-fundamentals.json`, 126 kB per course; production server on the same machine, one course authored today):

| what | result |
| --- | --- |
| parse and schema-validate 200 courses of that size (cold, all bodies) | 340 to 470 ms |
| heap retained after projecting 200 courses to the thin form | 0.9 MB (200 full course objects: 31 MB) |
| build the entity index: 2,613 entities (200 courses, 2,400 lessons) | 71 to 77 ms |
| sitemap set, index and the lesson urlset (2,400 URLs, 236 kB XML) | 119 ms |
| one API page of 100 lessons (120 kB JSON) | 29 ms |
| courses feed selection | 1 ms |
| IndexNow plan over all 2,613 entities | 80 ms |
| production `/sitemap.xml` (index) and an entity file, cold then warm | 57 to 146 ms |
| production feeds and API item or list, warm | 5 to 10 ms |
| resident memory of the production server after the whole QA run | about 300 MB |

These are one-machine, single-run figures, not a benchmark; the point is the order of magnitude and that cost grows linearly. Responses carry `s-maxage` so a CDN absorbs repeated reads. The authored curriculum is one course today, so the 200-course figures come from replicating that real file, not from a real catalogue. A dev server (Turbopack) is not a valid place to measure: it grew past 13 GB while compiling routes during the QA run and was killed by the container; use a production build.

## 11. Tests

- `tests/unit/discovery-entities.spec.ts`: flags (including the built-pages rule), URL scheme, entity invariants, relationships, real catalogue consistency.
- `tests/unit/discovery-surfaces.spec.ts`: JSON-LD validity and claims, sitemaps and the sitemap set, robots, feeds, OpenAPI.
- `tests/unit/discovery-api.spec.ts`: API, rate limiting, IndexNow.
- `tests/unit/discovery-routes.spec.ts`: the real route handlers.
- `tests/unit/discovery-m26.spec.ts`: route registry vs files on disk, lessons, newsroom, editions and hubs, IndexNow change coverage, feeds, OpenAPI validity and route enumeration, exact robots tokens and the owner flag, the real catalogue vs the pages.
- `tests/unit/discovery-jsonld.spec.ts`: the structured-data validator.
- `tests/unit/r0-sitemap.spec.ts`: the sitemap index, its files, uniqueness, caps, robots.
- `tests/discovery-qa.spec.ts`: crawler-view QA against a running server (see below).
- `scripts/verify-sitemap.mjs <baseUrl>`: every URL in every file against a running server.
- `tests/sql/discovery_indexnow.sql`: ledger access and constraints.

### Running the QA

Use a production build (`next build`, `next start -p 3107`), then
`PW_PROD=1 PW_BASE_URL=http://localhost:3107 npx playwright test --project=desktop tests/discovery-qa.spec.ts`. In a worktree whose `node_modules` is a symlink, Turbopack needs a temporary `turbopack: { root }` in `next.config.ts`, which must be reverted before committing. It checks robots.txt; private pages are noindex and unknown entities are real 404s with noindex; the index and every file (unique, at most 10,000 URLs); a sample of every page type (every index page): 200 without redirect, indexable, self-canonical with no query, one `h1`, unique title and description, description 50 to 200 characters, no `hreflang`, `lang="en"`, at least 400 characters of text and 3 internal links, valid structured data; up to 220 internal links from those pages all 200 with no redirect (breadcrumb URLs included); the API and OpenAPI; and every feed in both formats.

## Not covered

- No provider page exists, so there is no provider entity on any machine surface and the provider API collection is unpublished.
- The Supabase-backed newsroom reads (`dynamic-source.ts`) were exercised only through the live-compile fallback, not against a hosted database; the thin queries mirror the page loaders' filters but are not run against real rows.
- A per-instance rate limiter is not a distributed one.
- The internal-link crawl is capped (220 links) and the page audit samples three per type except index pages; `scripts/verify-sitemap.mjs` checks every listed URL for status, indexability and canonical, not for structured data.
- Course pages are one authored course today, so multi-course behaviour (pagination at 10,000, 200 courses) is proven on synthetic data, not a real catalogue.
- The crawler tokens were not re-read live (see section 4).
