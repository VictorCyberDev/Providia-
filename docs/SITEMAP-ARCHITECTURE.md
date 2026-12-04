# Sitemap architecture

Introduced in R0 as one flat sitemap; restated by M11/M26 (`docs/DISCOVERY.md`) as a sitemap index because the URL count grows with the curriculum (about 200 courses x 12 lessons is thousands of URLs on top of programmes, skills, careers and newsroom items).

## What is canonical

`/sitemap.xml` is the one canonical sitemap and it is a **sitemap index** (`<sitemapindex>`), not a flat `urlset`. It is the only sitemap named in `robots.txt` and the one to submit to Search Console and Bing Webmaster Tools.

- Route: `src/app/sitemap.xml/route.ts` (a route handler; `app/sitemap.ts` can only emit a flat urlset, so it was removed). Dynamic, with `s-maxage=3600, stale-while-revalidate=86400`, because newsroom items change daily.
- The files it lists:
  - `/sitemaps/core.xml`: home, hubs, guides, install, legal pages (from `buildSitemapSegments()` in `src/lib/search/sitemaps.ts`, the M5 builder).
  - `/sitemaps/discovery.xml`: indexable topic, country and taxonomy pages (M5 builder).
  - `/sitemaps/programmes-N.xml`: one evergreen URL per current programme, 10,000 per file (M5 builder).
  - `/sitemaps/entities/<type>-N.xml`: one set of files per live entity type that the M5 files do not already list (`course`, `lesson`, `path`, `career`, `skill`, `competency`, `newsroom`, `edition`, `hub`), 10,000 URLs per file (`SITEMAP_CHUNK`), numbered from 1 in URL order. Programmes and guides are not repeated here because the M5 files list them.
- `/sitemaps/entities/index.xml` is the same index restricted to the entity files, kept for earlier links. It is not in robots.txt.

Limits: the protocol allows 50,000 URLs and 50 MB per file. The cap is 10,000 URLs per file so each file stays small (about 236 kB for 2,400 lesson URLs) and cacheable, and the index stays far below its own 50,000-file limit. A test builds 900 courses x 12 lessons (10,800 lessons) and checks the split is 10,000 + 800.

## What a file may contain

A URL is listed only when all hold:

1. its entity type is live (`src/lib/discovery/flags.ts`: a type is live only when its page is built, and `provider` is not);
2. the entity has a page of its own (cycles and change records canonicalise to their programme and are never listed);
3. that page asks to be indexed (`indexable`): thin career, skill, competency and path pages (`noindex` by their own rule), no-news editions and today's edition (which is the `/today` page) are never listed, and pages that would answer 404 are not entities at all;
4. no other file already lists it. Every URL appears exactly once across the whole set (tested on the real catalogue and on synthetic data).

No faceted, filtered, paginated-list or search URLs are generated. One URL per canonical entity.

## lastmod

`<lastmod>` is a date the source recorded for the content, or it is omitted. It is never today and never the deployment date.

| URLs | lastmod |
| --- | --- |
| programmes | date the current cycle was last checked against the official page |
| guides | the guide's `updated` date |
| courses | the course `lastReviewed` |
| lessons | the `lastReviewed` of their course (lessons have no date of their own) |
| paths | latest `lastReviewed` among the published courses they sequence, omitted when none is published |
| careers, skills, competencies | the framework review date |
| newsroom items | newest fact date in the item, else the edition date it was compiled for, else omitted |
| archived editions | the day the edition was stored |
| hubs | newest date among what they list; omitted for `/partners` and `/partners/widgets` |
| core pages and discovery hubs | omitted: the M5 builder stamps them with the build date, which says nothing about content, so the index drops it (guides keep their real `updated` date) |

An index entry omits `<lastmod>` because the application does not record when each generated child sitemap file changed. That optional field refers to the child file itself, not the dates of its pages. An expiry or removal can update the file without changing any remaining page's `<lastmod>`. The child files retain their source-backed page-level dates.

## robots.txt

`src/app/robots.ts` emits exactly one `Sitemap:` line, `{SITE_URL}/sitemap.xml`. `DISCOVERY_LIST_ENTITY_INDEX` no longer exists: the index already lists the entity files.

## Checks

- `tests/unit/r0-sitemap.spec.ts`: `/sitemap.xml` is an index; every listed file answers 200 as a urlset; no URL appears twice across files; every file is at most 10,000 URLs; every M5 URL and segment is still listed; unknown names are 404; robots names only `/sitemap.xml`.
- `tests/unit/discovery-surfaces.spec.ts` and `discovery-m26.spec.ts`: pagination at the chunk size, dedup against the M5 files, lastmod rules (including the dropped build-date lastmod), noindex and missing pages absent, the sitemap set against the real catalogue and the pages.
- `tests/unit/m5-*.spec.ts` (search indexability, architecture, integrity) are unchanged and must stay green: the M5 builder and its canonical and indexability decisions are untouched; the index only wraps it.
- `node scripts/verify-sitemap.mjs <baseUrl>` against a running production build: robots names one sitemap; the index is a `sitemapindex`; every file is a `urlset` of at most 10,000 URLs; no URL repeats across files; every URL returns 200 with no redirect, is not `noindex` and canonicalises to itself. `VERIFY_LIMIT=N` samples N URLs.
- `tests/discovery-qa.spec.ts`: the page-level audit over a sample of every page type.

## Changing it

Add URLs by adding an entity type to `src/lib/discovery/entities.ts` (with its page and an entry in `BUILT_PAGE_ROUTES`), never by editing a route. A new indexable page type that is not an entity needs a decision in `src/lib/search/surface-compiler.ts` first, so it is not listed and `noindex` at once. Do not list a redirect (the verify script caught `/skills/competencies`, which redirects to `/skills`).
