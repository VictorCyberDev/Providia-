# Public career and learning authority graph pages (M25)

Goal: expose the strongest parts of the Career and Learn graph as canonical, crawlable, server-rendered pages whose value is the relationships between entities (Role -> Skill -> Course -> Project -> Evidence -> Opportunity), not keywords. No login. No client-only content.

## Routes

| URL | What it is |
| --- | --- |
| `/careers` | Roles grouped by school, 24 per page (`?page=`) |
| `/careers/<role-id>` | One role: requirement table, competencies, courses per skill, paths, tasks, evidence levels, related-by-field opportunities |
| `/skills` | Skills grouped by competency, 8 competencies per page |
| `/skills/<skill-id>` | One skill, id verbatim (`/skills/ai.rag-pipeline-design`) |
| `/skills/competencies/<id>` | One competency (the canonical URL fixed by `src/lib/discovery/urls.ts`) |
| `/competencies`, `/competencies/<id>` | Aliases only: permanent redirect to `/skills` and to the canonical competency URL. No second indexable copy. |
| `/learn/paths` | Learning paths grouped by school, 12 per page |
| `/learn/paths/<id>` | One path: ordered steps, optional branches, milestones, hours, skills, proof, roles |

`learn/paths` is a static segment so it wins over `learn/[slug]`.

## Code

Everything shared lives in `src/components/web/graph/` (the only non-page path this workstream owns):

- `model.ts`: pure data assembly. `buildGraph(input)` builds the indices; `roleView`, `skillView`, `competencyView`, `pathView` build what a page shows; `verdictFor` is the thin-page rule; `roleMeta`/`skillMeta`/`competencyMeta`/`pathMeta` build titles and descriptions from the data; `relatedOpportunities`; `evidenceLevelInfo`; `paginate`; `breadcrumbJsonLd`. No fs, no framework imports.
- `load.ts`: server-only loader (framework registry, `content/courses`, `content/paths`, the curriculum matrix and per-school plans, mastery assessments/projects/simulations). `getGraph()` is memoised. `liveEntity()` and `liveKeys()` read the discovery entity index; `hrefFor()` decides whether a link may be rendered.
- `seo.ts`: `graphMetadata` (canonical, robots) and `entityJsonLd` (discovery `jsonLdFor`, one correction below).
- `ui.tsx`, `lists.tsx`: server components. `EvidenceLevels` is the shared "Providia evidence levels" explanation; it is derived from `src/domain/career/evidence.ts` (`KIND_LEVEL`, `ALLOWED_AUTHORITY`), so it cannot drift from the rules.

Every page follows the discovery contract (docs/DISCOVERY.md): entity from `getEntityIndex()` or `notFound()`, `alternates.canonical` = the canonical path, `jsonLdFor` through `serializeJsonLd`, `relatedLinks` rendered as `<nav aria-label>` groups, a visible "Last updated" line and the provenance statement. A BreadcrumbList is emitted from the same list that renders the visible breadcrumb, so they cannot disagree.

## Honesty rules (enforced in code and tests)

- The framework is authored by Providia. Every page says it is not derived from employer postings, salary data or hiring outcomes.
- A course "teaches" a skill only if it is an authored course (a file in `content/courses`). Courses that exist only in the curriculum plan are labelled "Planned, not yet published" and are never linked. Path steps are shown with that label too.
- "Reaches the target" compares a course's declared level ceiling with the role's target. It says what the content can establish, never what a learner has achieved.
- "Highest level Providia's published content can currently establish" is computed from course ceilings plus assessments (assessed) and projects/simulations (demonstrated). When none exist, the page says the skill cannot currently be proven beyond a claim.
- Hours: authored course estimate where published, curriculum plan estimate otherwise (labelled), unknown stays unknown and the total says it is a lower bound.
- Opportunities are shown only as "related by field": open, non-scam listings whose `fields` match a fixed school-to-field map (`OPPORTUNITY_FIELDS_BY_SCHOOL`: ai -> computing; sw -> computing, engineering; lead -> business; career -> none). The page says this is not a match or an eligibility check. Plus status never changes this.
- No link is rendered to an entity that has no page (not live, or no relationships). `hrefFor` returns null and the name is printed as text. So `DISCOVERY_ENTITIES` can switch types on one at a time without producing dead links.
- Simulations, projects and assessments are listed as text (title, summary, effort, skills covered). They live behind sign-in under `/app/proof`, so they are not linked from public pages.

## Thin-page rule

`THIN_PAGE_MIN = { career: 3, skill: 3, competency: 2, path: 3 }` in `model.ts`; `verdictFor(type, relationships)`:

- 0 relationships: `missing`, the page answers `notFound()`, and no link points at it.
- below the minimum: `noindex`, robots `noindex,follow`; the page renders for people, is left out of the index pages and static params.
- otherwise `ok`.

Relationship counts: role = required skills; skill = prerequisites + dependents + related + roles + published courses + tasks + paths; competency = skills; path = steps. With the committed catalogue every role, path and all 187 skills are `ok` (reported by the unit test), so nothing is hidden today; the rule applies as the framework evolves or entities are added.

## Metadata

Titles and descriptions are generated from the record (name plus real counts), unique across all pages (tested), at most 160 characters. The facts and basis sentence are never the part that gets clipped: the lead summary is shortened, the counts and the "not hiring or salary data" note stay. The root layout adds ` · Providia`.

## JSON-LD

The entity block is `jsonLdFor` from discovery: Occupation inside a WebPage for roles, DefinedTerm for skills and competencies, a WebPage with an ordered ItemList for paths. One correction in `seo.ts`: a path whose steps are all unpublished would carry an empty ItemList (discovery only lists live courses), so the list is dropped instead of showing zero items. Index pages emit a CollectionPage with an ItemList of exactly the items on that page. No ratings, offers, salary, credentials, accreditation or employment claims (`validateJsonLd` plus a key scan in tests).

## Static generation and caching

`generateStaticParams` returns the live keys of the type (about 290 pages with everything on: 32 roles, 187 skills, 35 competencies, 39 paths), so output is bounded. When a type is not live it returns `[]` and the route renders on demand then answers 404. The `(web)` layout revalidates hourly. Index pages read `searchParams` for pagination, so they render per request; the work is in-memory and small.

## Tests

- `tests/unit/graph-model.spec.ts` (25): relationship integrity over the real framework, authored courses, curriculum matrix, paths and mastery tasks; thin-page rule; views; evidence levels; related opportunities; pagination; breadcrumb; agreement with the discovery contract.
- `tests/unit/graph-seo.spec.ts` (11): metadata uniqueness and length for every page, JSON-LD validity and truthfulness for every entity, link-target integrity under all-live and none-live.
- `tests/graph-pages.spec.ts` (16 per viewport): needs a running server with the types live (see docs/integration/graph.md). Skips with a reason when they are not.

## Not covered

- No pages for projects, simulations or assessments (they are behind sign-in) and none for programme-to-role mappings beyond "related by field".
- The requirement table scrolls inside its own container on a 375px screen rather than reflowing into cards.
- Only one course is authored (`ai-fundamentals`), so most skills show "No published course yet" and the planned list. That is the real state, not a placeholder.
- The sitemap and entity API list every live entity, including any that would be `noindex` here. None are today.
