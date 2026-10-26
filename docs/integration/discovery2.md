# Integration changes for the orchestrator (workstream: discovery2, M11 + M26 finalisation)

Everything below is outside the discovery2 owned paths, or an operational step. It supersedes the matching items in `docs/integration/discovery.md` (items 5 and 6 are done).

## 1. BLOCKING: `next build` fails on `src/app/api/cron/indexnow/route.ts`

The file re-exports segment config:

```ts
export { POST, maxDuration, dynamic } from "@/app/api/indexnow/route";
```

Next rejects it: `Next.js can't recognize the exported 'dynamic' field in route. It mustn't be reexported.` (reproduced with `next build`; the build stops with a Turbopack error). Replace the file with:

```ts
// Scheduled entry point for IndexNow submission (pg_cron calls /api/cron/<job> for every job). Same handler, same secret check.
export { POST } from "@/app/api/indexnow/route";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
```

I applied exactly this locally to run the production build for the QA, and did not commit it (the file is not in this workstream's paths).

## 2. next.config.ts: trace the files the machine surfaces read

`/sitemap.xml` and `/sitemaps/**` now compute page verdicts from the career graph (which reads the curriculum plan and the mastery tasks) and the feeds, API and IndexNow read the same index. Add (merge into `outputFileTracingIncludes`, using the existing `courseFiles`, `planFiles`, `simulationFiles`):

```ts
"/sitemap.xml": [...courseFiles, ...planFiles, ...simulationFiles],
"/sitemaps/**": [...courseFiles, ...planFiles, ...simulationFiles],
"/feeds/**": [...courseFiles, ...planFiles, ...simulationFiles],
"/api/public/**": [...courseFiles, ...planFiles, ...simulationFiles],
"/api/indexnow": [...courseFiles, ...planFiles, ...simulationFiles],
"/api/cron/indexnow": [...courseFiles, ...planFiles, ...simulationFiles],
```

(`/sitemap.xml` and `/sitemaps/**` currently carry only `courseFiles`; `/feeds/**`, `/api/indexnow` and `/api/cron/indexnow` carry nothing, so on Vercel they would see no courses.) Without the plan and simulation files `verdicts.ts` throws a clear error and the index keeps every page listed; it never publishes verdicts computed from partial data.

## 3. Environment

| name | change |
| --- | --- |
| `DISCOVERY_ENTITIES` | now defaults to every built type (course, lesson, path, career, skill, competency, newsroom, edition, hub, programme, guide, opportunity, change). Leave it **unset**. Use `-<type>` only as an emergency off-switch. It cannot switch on `provider` (no page) |
| `DISCOVERY_LIST_ENTITY_INDEX` | removed; unset it. `/sitemap.xml` is the index and already lists the entity files |
| `DISCOVERY_AI_TRAINING`, `INDEXNOW_KEY` | unchanged (owner decisions, see `docs/DISCOVERY.md` section 4) |

## 4. Search Console and Bing Webmaster Tools

Submit `https://<host>/sitemap.xml` (now an index). If the old flat sitemap was already submitted, nothing to resubmit: same URL, new content. Do not submit the child files.

## 5. Findings in pages this workstream does not own (found by `tests/discovery-qa.spec.ts`, production build)

Each is listed in `KNOWN_FINDINGS` in the QA spec with its owner; the spec fails if one stops reproducing, so remove the entry when you fix it.

1. `src/app/(web)/opportunities/[programme]/page.tsx`, JSON-LD:
   - The `BreadcrumbList` is Opportunities, `<category>` (for example Internships and graduate programmes), programme. The visible breadcrumb is Scholarships, `<country>`, programme (`/scholarships`, `/scholarships/austria`). Make the JSON-LD use the same list that renders the visible breadcrumb (as `src/components/web/graph` does) so they cannot disagree.
   - `about.funder` on the `MonetaryGrant` asserts that the organiser funds the grant, using the organiser string from the listing (for example `Institute of Science and Technology Austria (ISTA)`), which is not on the page in that form. Either drop `funder` (the page already states the organiser) or print the exact organiser text on the page. `docs/DISCOVERY.md` lists funder claims as ones Providia does not make.
2. `src/app/(web)/page.tsx` (235 characters) and `src/app/(web)/scholarships/page.tsx` (202): meta descriptions longer than search results show; keep to about 160.
3. `src/app/(web)/about/page.tsx` and `src/app/(web)/terms/page.tsx`: meta descriptions of 37 and 39 characters say nothing; write one real sentence each. The About page's `AboutPage.name` is not a visible heading; use the visible `h1` text.
4. `src/app/(web)/newsroom/[slug]/page.tsx`: shows a visible breadcrumb but emits no `BreadcrumbList` (optional; add one with `Newsroom` then the item).
5. `src/app/(web)/today/[date]/page.tsx`: `/today/<today's date>` and `/today` are two indexable URLs with the same content. Discovery already leaves `/today/<today>` out of the sitemap; also make that page's canonical point at `/today` when the date is today (and remove the self-canonical), or `noindex` it.
6. `src/app/(web)/learn/[slug]/[lessonId]/page.tsx` (optional): add a visible "course content reviewed" date and `dateModified` from the course's `lastReviewed`, which is already the lessons' sitemap `lastmod`. The nested `Course` inside `LearningResource.isPartOf` has no description (valid for a reference).
7. `src/app/(web)/skills/competencies/page.tsx` redirects to `/skills` (permanent). It is deliberately not a listed hub. Nothing to change; do not link to it.

8. `src/components/web/graph/lists.tsx` (index pages `/careers`, `/skills`, `/learn/paths`): the `CollectionPage` JSON-LD `name` ("Career roles on Providia", "Skills on Providia, by competency", "Providia learning paths") is not the page's title or `h1` ("Career roles and the skills each one asks for", "Skills, grouped by competency", "Learning paths, in order, mapped to roles"). Use the same string as the `h1`.
9. `src/app/(web)/partners/page.tsx`: meta description is 256 characters; keep to about 160.

Fixed in owned files: path `ItemList` positions (`src/lib/discovery/jsonld.ts`), the course page's `timeRequired` (`src/app/(web)/learn/[slug]/page.tsx`, shows exact hours like the page does).

## 6. Tests outside the owned paths that I had to touch

`tests/unit/graph-seo.spec.ts` and `tests/unit/graph-model.spec.ts`: one case each ("when a type is not live ...") relied on the old default flags. They now build the "none" index with `liveSwitch("programme,opportunity,change,guide")`, i.e. the types that existed before the graph pages. The assertions are unchanged.

Pre-existing failures, unrelated to this workstream and unchanged: `tests/unit/m5-search-integrity.spec.ts` (2 tests) and `tests/unit/opportunity-domain.spec.ts` (1 test) fail because the committed `src/data/opportunities.ts` carries no `domain` identity (see item 7 of `docs/integration/discovery.md`; `npm run catalogue` is the generator).

## 7. Operations

- pg_cron for IndexNow is unchanged (`POST /api/cron/indexnow` with the bearer secret). The first run will submit every indexable page-owning URL once (thousands once the curriculum is complete; batches of at most 10,000).
- The Supabase-backed newsroom read (`src/lib/discovery/dynamic-source.ts`) uses `adminDb()` and the `growth_content_*` and `authority_fact_refs` tables (migrations 0070 to 0074). It was not run against a hosted project here; it falls back to the live compile on any error or when the tables are empty, as the pages do.
