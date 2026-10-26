# Career launch (M16 + M29)

Bridge between preparation and opportunity. It extends the existing opportunity architecture (Provider, Programme, Cycle, verification, eligibility, Passport, Application OS, lifecycle) rather than adding job tables. It never outputs a probability of being hired, shortlisted or selected, and it never invents a fact: every career requirement is KNOWN (stated by the official source) or UNKNOWN.

## What exists

| Part | Where |
| --- | --- |
| Career requirement model, matching, NBA, interview domain (pure) | `src/domain/launch/**` |
| Server services, stores, ingestion, loaders | `src/lib/launch/**` |
| Pages | `/app/launch`, `/app/launch/interviews`, `/app/launch/interviews/[id]` |
| API | `/api/launch/{dashboard,profile,interviews/progress,interviews/sessions,...}` |
| Authored interview content (64 questions) | `content/interviews/*.json` |
| Migrations | `0060` to `0064` |
| SQL tests | `tests/sql/launch-career.sql`, `tests/sql/launch-interviews.sql` |

## Opportunity model

- New domain kinds: `apprenticeship` and `job` (alongside internship, traineeship, graduate programme, research opportunity, fellowship, grant, accelerator). Added to `src/lib/opportunity-domain.mjs`, `src/data/types.ts`, and the SQL vocabulary (0060). Jobs are accepted only through the same strict path as everything else: a stated closing date, an official page, the recheck path. They earn their place because they get the differentiated intelligence below (skill requirements against evidence, hard requirements as known/unknown), which a plain listing does not give.
- A record may carry a `career` block: `skills` (registry skill id, required level, `hard` or `preferred`), `workAuthorization`, `location`, `languages`, `degree`, `experience`, `compensation`, `roleIds`, `statedSkillsText`. Each is `{"state":"known","value":...}` or `{"state":"unknown"}`; omitted means unknown. `parseCareerBlock` is strict: a malformed field becomes unknown and is reported, never repaired. The database mirrors this (`opportunity_career_requirements`, 0060) and refuses any other shape.
- `location.mode = in_person` means the source gives a physical place and does not say on-site or hybrid. It is never upgraded.
- Lifecycle: expired is never open. A stated closing date that has passed is `closed`. With no stated date, an opportunity counts as open only if verified within 21 days, otherwise it is `unverified` and not shown as open.

## Seven separate results (`assessCareerMatch`)

1. Lifecycle (open or not).
2. Eligibility: M7's rules (country, level, CGPA, conditions) plus work authorization, location, language, degree, experience, each tri-state. It reuses M7's `decideEligibility` (extracted from `assessEligibility`, behaviour unchanged for M7 callers) with an opt-in `decisiveMismatch`: one stated mismatch backed by verified eligibility evidence is decisive even while other facts are unknown. Without verified evidence a mismatch is only "possibly eligible".
3. Qualification: skills against the learner's career-domain evidence levels. `qualified` (all must-haves met), `almost` (every unmet must-have is real evidence within one level; a self-declaration never counts toward almost), `not-yet`, `unknown` (the source states no skills: never "qualified"). Preferred skills never block.
4. Demonstrated skills (demonstrated or validated) reported separately.
5. Preferences (M7 fit plus work mode and pay): never gate anything, unknown when the source does not say.
6. Readiness: M7 `assessReadiness`; an unlisted requirement set is unknown, not complete.
7. Priority: M7 `assessPriority`; no stated closing date gives "need more information", never an invented number of days.

Buckets on the page: qualified now, almost there, not yet, skills not stated, not open to you; closed or unverified ones are in a collapsed section labelled never shown as open. Plus status, sponsorship and payment play no part in any result (tested).

## Combined next best action (`nextBestLaunchAction`)

Deterministic tiers, each action with reasons:
0 deadline-critical step of a started application; 1 application in flight; 2 submitted application whose process includes an interview (practise it); 3 qualified and not started (apply) or the profile facts that block knowing; 4 the skill step that unlocks a saved opportunity or the nearest almost-there one (finish prerequisite, complete course, verify evidence, strengthen project, or an honest "no course yet"); 5 the primary goal's gap, or setting a goal; 6 interview baseline; 7 check the source for facts it does not state. The learning steps reuse the career domain: a synthetic role is built from the opportunity's stated skills and run through `diagnose` and the career `nextBestAction`. Applications go through the Application OS plan, so an application on a career opportunity uses the same `Application`, readiness and lifecycle machinery; Providia never submits for the learner.

## Application OS

Career opportunities are ordinary `Opportunity` records, so `actions.startApplication`, `assessReadiness`, `buildApplicationOsPlan` and M10 lifecycle apply unchanged. `src/lib/launch/application.ts` only adapts them. Nothing is a second application model.

## Interview preparation

- `content/interviews/<set>.json`: one set for each of the 11 AI and Automation roles (4 questions each), a behavioural set (10) and a scholarship and admissions set (10): 64 questions. Each has a competency, difficulty, format, strong-answer points, red flags and a 3 to 5 criterion rubric with descriptors. A role question must name skills that are requirements of that role, and its competency must be the competency of one of them (validated).
- Plan: the role's competency areas come from its requirements (core 3, important 2, supporting 1), questions are picked heaviest area first, easier before harder, plus two behavioural questions.
- Evaluation is deterministic: rubric marker coverage (70%) and structure (30%: STAR elements, ownership, specificity, reasoning), with caps for answers too short, repetitive, or reading as a keyword list, and a bare number does not count as specificity. The number is COVERAGE of expected points, not correctness and not a prediction. Optional AI suggestions go through an injected provider (Groq in production, fake in tests), are reduced to three plain-text fields, carry no score (the database refuses one) and are labelled unverified.
- Practice never produces skill evidence: no code or SQL in this workstream references the evidence ledger (tested in unit and SQL tests).
- Trend per competency: improving, steady, declining, or "not enough answers yet" (unknown is not steady).
- Storage with RLS (0062 to 0064): sessions, answers, evaluations; writes are server only; learners read and delete only their own; composite foreign keys make attaching an answer to someone else's session impossible.

## Ingestion

`src/domain/launch/ingest.ts` reads schema.org `JobPosting` JSON-LD from an employer's or programme's OWN page. It records only stated facts, never salary figures or prose, never infers remote, work authorization or skills, rejects a posting with no stated closing date or whose organisation differs from the source, and writes into `collected_opportunities` like the existing collector (same domain sync, verification and M12 recheck). The runner enforces robots.txt (RFC 9309, unreachable robots.txt means skip), keeps pages on the source's hosts, caps pages per run and validates each source's recorded permission basis.

### No live career source is connected yet

`CAREER_SOURCES` in `src/lib/launch/ingest/sources.ts` is empty on purpose. What was tested from the build environment (2026-10-25, through the proxy):

| Probe | Result |
| --- | --- |
| `https://boards-api.greenhouse.io/v1/boards/anthropic/jobs` | HTTP 200, public JSON. States title, location and a location-type tag; no closing date, no requirements. |
| `https://job-boards.greenhouse.io/anthropic/jobs/<id>` | HTTP 200; no JSON-LD, no `validThrough`. |
| `https://api.lever.co/v0/postings/palantir?mode=json` and a hosted posting page | HTTP 200; the page has JSON-LD but no `validThrough`. |
| `https://www.outreachy.org/robots.txt`, `https://summerofcode.withgoogle.com/robots.txt` | HTTP 404. |

None of these states a closing date in a machine-readable field, and a posting without one is rejected by design (it could not be rechecked or shown honestly as open). No terms review was done for them, so none was added. The owner must configure: a source entry with pages that carry a JobPosting with `validThrough`, and a recorded `permission.basis` (terms or official feed permit it; robots checked), then enable the `career-ingest` cron job (docs/integration/launch.md). Nothing is seeded and no listing is invented. Until then the Launch page lists the career kinds already in the catalogue (fellowships, graduate programmes, grants, one internship) whose career facts are all unknown.

## Not done, plainly

- The Launch page and interview screens were type-checked and linted but not rendered in a browser: the dev server could not run in this sandbox (Turbopack rejects the symlinked `node_modules`; webpack fails on an existing `node:crypto` import in `src/lib/errors.ts`). No Playwright UI test was written.
- No existing catalogue record has a `career` block yet, so qualification shows "skills not stated" for all of them until an editor records stated skills.
- The build script does not yet pass `career` through or accept empty levels (see docs/integration/launch.md); until applied, ingested or hand-authored career blocks do not reach the built catalogue.
- Rechecks cover only cycles with a deadline (`recheckBatch`), so a deadline-less listing is not rechecked and falls to "unverified" after 21 days.
- Questions are authored in English only; the deterministic markers measure presence of expected content, not correctness.
- No UI to edit goals; it links to `/app/learn`.
