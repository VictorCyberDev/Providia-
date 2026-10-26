# M30 acceptance: what is proven, how, and what is not

This is the end-to-end acceptance record for the learner journey, the growth chain and machine discovery. It states for each assertion where the proof lives and what kind of proof it is. The milestone-by-milestone view is `docs/MILESTONES.md`. Changes made in other workstreams' files and anything the orchestrator must still do are in `docs/integration/acceptance.md`.

## How to run it

```
NEXT_PUBLIC_DEMO_MODE=1 npx playwright test --project=unit tests/unit/m30-journey.spec.ts tests/unit/m30-growth.spec.ts tests/unit/m30-discovery.spec.ts tests/unit/m30-regression.spec.ts
REHEARSAL_DB=m30_acceptance PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh   # replays all migrations, then every tests/sql/*.sql including m30-journey.sql and m30-growth.sql
```

Result recorded for this document (run in this worktree, final tree): the four M30 specs pass (31 journey steps, 10 growth, 7 discovery, 15 regression, 63 tests); the whole `unit` project passes (1880 passed, 7 skipped; the baseline before M30 was 1817 passed, 7 skipped); the rehearsal replays 92 migrations on a fresh database and every SQL test, including the two M30 ones, passes; `npx tsc --noEmit` and eslint over the M30 paths and the files changed for the fixes are clean.

## The three kinds of proof

| Kind | Meaning | Where |
| --- | --- | --- |
| **SQL** | Executed on a real (local, rehearsal) Postgres 16 with the project's own migrations applied. The refusal is made by a constraint, trigger, privilege or security-definer function, not by application code. | `tests/sql/m30-journey.sql`, `tests/sql/m30-growth.sql` |
| **Domain code** | The real application modules (`src/domain/**`, `src/lib/**` services, API handlers, hooks) run in-process over the in-memory stores the workstreams shipped (`FakeLearnStore`, `MemoryMasteryStore`, `memoryCareer`, `memoryLaunchStore`, `MemoryDistributionStore`). The rules are the real rules; the storage is a fake that implements the same rules as the migrations (for example `ALLOWED_AUTHORITY` is the TypeScript twin of migration 0045). | `tests/unit/m30-*.spec.ts`, `tests/m30/world.ts` |
| **Static contract** | The test reads source or SQL text and asserts a property (for example "the review route calls `recordCompletionIfComplete`", "the sender never imports a write path"). It proves the contract is present, not that it runs. | marked `static contract` in the test names |

The in-memory journey and the SQL journey tell the same story twice. Where a DB-enforced refusal exists, both are present: the domain test proves the application refuses, the SQL test proves the database would refuse even if the application did not.

## NOT verifiable here (and therefore not verified)

None of these were run. Anything in the matrix that depends on them is PARTIAL at best.

| Not verified | Why | Consequence |
| --- | --- | --- |
| Hosted Supabase Auth (real JWTs, sessions, email confirmation) | The journey authenticates with the API's test header (`x-test-user`); the SQL tests emulate the `authenticated` role with `set local role` and `request.jwt.claims`. | Step 1's "valid identity" is the handler's identity gate, not Supabase's token validation. RLS is proven for those roles on a local database, not on the hosted project. |
| Real payments (Paystack) | The M30 regression only checks that kobo prices come from the server, signatures verify only with the right key, and references are Providia's own. `src/lib/paystack.ts`, `src/lib/payments.ts`, `src/app/api/pay/**` and billing migrations were not touched. | No money moved; no webhook from Paystack was received. |
| A real AI provider (Groq) | Evaluators and the Lecturer run against `fakeJudge`, `scoresAll`, `solveFromRubric` and degraded mode. | What is proven is the policy around the AI: its output is untrusted, perfect AI scores cannot rescue work that fails deterministic checks, with the evaluator off correct work waits for a human. The quality of a real model's proposals is not measured. |
| Real email or WhatsApp delivery, Telegram | The Distribution worker runs against a counting fake sender keyed by the real idempotency key. There is no WhatsApp or generic social sender in the product by design (`docs/DISTRIBUTION.md`); those channels export. | "Sent exactly once" is proven against the fake. A real provider's duplicate-suppression and bounce handling are not. |
| Google Search Console, Bing, IndexNow acceptance | Sitemaps, feeds, API and JSON-LD are validated by the repository's own validator (`validateJsonLd`) on the real index. No search engine fetched anything. | Indexing is unproven. |
| Browser behaviour: layout at phone width, keyboard use, screen reader | No dev server or browser was started, and `next build` cannot run in this worktree because Turbopack refuses a `node_modules` symlink that points out of the filesystem root (the attempt failed with exactly that error). | UX cells in the matrix are PARTIAL. The browser specs that exist (`tests/career-app.spec.ts`, `tests/twin-home.spec.ts`, `tests/graph-pages.spec.ts`, `tests/learn-reader.spec.ts`, `tests/provenance-pages.spec.ts`, `tests/discovery-qa.spec.ts`, the control-room specs) were not run by M30. |
| pg_cron firing, the Vercel cron route calling a real database | Schedules exist in migrations 0074, 0090 and 0091 and the routes exist; nothing fired them. | A schedule being present is not a job having run. |
| Production data | Every run is on fixtures or on the real catalogue files read from disk. | No claim about live users. |

## Learner journey: 31 steps

File: `tests/unit/m30-journey.spec.ts` (one shared learner, one shared evidence ledger, strictly ordered; a failure is prefixed `M30 JOURNEY STEP n`). Fixtures: `tests/m30/world.ts`. DB twin: `tests/sql/m30-journey.sql` (steps 2, 13 to 22 and 30). "Neg" is the forbidden shortcut each step proves is refused.

| # | Step | Proof | Neg (refused) |
| --- | --- | --- | --- |
| 1 | A valid learner identity; no identity, no data | Domain | no session gives no data; an id smuggled in the query string does not select someone else's state |
| 2 | Choose a primary goal through the goal service | Domain + SQL (goal function under RLS) | the client cannot choose owner, primary flag or a role outside the framework |
| 3 | Career Intelligence diagnosis of the goal | Domain | the readiness label cannot be set by the client; label and coverage query parameters change nothing |
| 4 | Required competencies and skills with importance and target | Domain | a skill the role does not ask for is never shown as a requirement |
| 5 | Current evidence: an empty ledger makes every requirement `no_evidence` | Domain | a forged authority cannot create evidence (a learner cannot vouch for assessed or demonstrated work) |
| 6 | Unknowns are shown and unknown is not shown as a failure | Domain | nothing is "weak", "learning" or "proof" without evidence |
| 7 | Skill gaps ordered by impact | Domain | a client sort parameter changes nothing; the order is deterministic |
| 8 | Readiness label and coverage with an explanation, never a hiring probability | Domain | a key scan over the whole overview finds no probability-like key; the scanner is proven not vacuous by planting one |
| 9 | A learning path from `content/paths` | Domain (real authored content) | the path never routes to a course that is not on disk or fails the schema |
| 10 | Open a real course that teaches a gap skill, chosen dynamically | Domain (real authored content) | a client-set "completed" flag is accepted nowhere; no certificate straight away |
| 11 | Lesson content is substantive: the real audit thresholds hold | Domain (the repository's course audit) | placeholder text and a thin lesson fail the same audit |
| 12 | AI Lecturer: context from canonical state, no answer-key leakage, degraded mode | Domain (fake provider) | the lecturer cannot be talked into recording completion and refuses during a live attempt |
| 13 | Exercise: a self-check creates no evidence; evidence only when every lesson is passed on the server | Domain + SQL | a replay writes nothing; lessons met is not course complete |
| 14 | Course assessment scored on the server: `assessment_passed` per skill, authority `system`, only for skills with at least two items at or above the pass mark | Domain + SQL | a graded attempt cannot be graded again; forged answers are refused without grading |
| 15 | Course project through the bridge: submission, deterministic checks, AI proposal, reviewer decision, `project_accepted` | Domain + SQL | not enrolled in this exact version is blocked; failing structural checks needs revision and the AI is not asked; perfect AI scores cannot rescue failing checks; evaluator off means wait for a human |
| 16 | Work simulation (`ai-agent-workflow-design`): deterministic checks, evidence only when policy is met | Domain | work that does not meet policy yields no simulation evidence |
| 17 | Every legitimate evaluation is recorded append-only | Domain + SQL (privileges) | an accepted decision is final; a second deterministic row or a self-review is refused; there is no update or delete path |
| 18 | Evidence in the ledger with the right authority per kind | Domain + SQL (0045 rules) | a record whose authority cannot vouch for its kind is ignored and reported, never counted |
| 19 | The accepted artifact appears as Proof of skill in the Passport read model | Domain + SQL | only accepted work appears: not revisions, not another learner's pending work |
| 20 | Completion requirements: every lesson, the assessment and the project | Domain + SQL | completion is per learner and per version; the learner with a pending project is not complete |
| 21 | Certificate issued only now, carries course and version, verifies publicly without private fields unless consented | Domain + SQL | an incomplete learner cannot get a certificate by any door, including the store function called directly; an issued certificate cannot be edited |
| 22 | Career Intelligence recalculated after each evidence change; snapshots stored; the delta shows moved skills | Domain + SQL (snapshot dedupe) | recompute is scoped to its own learner; a learner with no goal gets no snapshot |
| 23 | The next best action changes because the evidence changed | Domain | never sends the learner back to the course just evidenced, nor to an unpublished course |
| 24 | Role and opportunity recommendations update from the same evidence | Domain | scam-flagged and expired listings are never recommended; Plus plays no part |
| 25 | Discover a relevant career opportunity | Domain (see "Made real, and where it could not be" below) | expired and scam-flagged clones are never discoverable as open; a malformed career block is treated as absent |
| 26 | Provenance: each fact, its source and its check, never more than the record says | Domain (real explainer) | a fact the record never checked is not shown as confirmed or given an invented date |
| 27 | Eligibility is tri-state with unknown preserved | Domain | a stated mismatch is stated, not softened; a strong qualification never turns unknown into eligible |
| 28 | Opportunity readiness: qualification fit, eligibility and document readiness are three results | Domain | a self-declaration never counts toward "almost"; an unstated skill list is unknown, never "qualified" |
| 29 | Move into the Application OS through the existing store | Domain (real store actions; `Date.now` frozen only around `startApplication`) | no route to the submit stage without the gates; Providia never submits, the last step is the official portal |
| 30 | Interview preparation: plan and a practice session scored deterministically | Domain + SQL (launch interviews are covered by `tests/sql/launch-interviews.sql`) | practice creates no skill evidence; another learner cannot read or answer the session |
| 31 | A new explainable next best action from the Career Twin and a "what changed" list from real timestamps | Domain (real `loadTwinFor` with injected `TwinDeps`, `buildTwinInput`, `assembleTwin`) | no rows means no invented changes; a future-dated row has not happened; a forged record does not become proof; the Twin is built for the authenticated learner only |

### Made real, and where it could not be

- **Step 25.** No real catalogue record carries a `career` block (the `content/` loader and `scripts/build-opportunities.mjs` support it, but nothing has been authored yet). So the test registers a labelled synthetic clone of a real record, with a valid career block, in `OPPORTUNITIES` and removes it in `test.afterAll`. Everything downstream (ingest validation, matching, eligibility, provenance, readiness, Application OS) is real code over that record. The step is therefore real in code and synthetic in data; it cannot show that a real employer's posting ingests correctly.
- **Step 10 deviates from "path first".** The step picks the course the Career next-best-action points at when it teaches the NBA skill or a gap skill, and otherwise the path-first course, and records the choice in `S.choice`. Reason: the Career NBA can recommend a prerequisite course that is outside the mapped path, and taking the path-first course left the NBA unchanged at step 23, which would have made the "NBA changes because evidence changed" assertion false for a reason unrelated to the product. Steps 18, 22 and 23 are course-agnostic so they hold whichever course is chosen. This is recorded as an observation in `docs/integration/acceptance.md`: the NBA and the path can disagree.
- **Steps 13 to 21 and 30 use in-memory stores for the application layer**, with the SQL twin proving the database half. They do not prove that the Supabase-backed store (`supabaseStore()`, `supabaseMasteryStore()`) maps correctly onto the migrations; that mapping is only covered by each workstream's own SQL tests.
- **Step 20, trust boundary.** The store's `verifyCompletion` takes the project-accepted flag as an input. A caller that passes `true` is believed (`learn_verify_completion` is service-role only). The test does not assert otherwise; the service computes the flag from accepted artifacts. This is a documented boundary, listed under known gaps.
- **Step 1.** Authentication is the test header, see "NOT verifiable".

## Growth chain

File: `tests/unit/m30-growth.spec.ts` (pure domain code, in-memory queue, counting fake sender, static contract checks that read the SQL) and `tests/sql/m30-growth.sql` (the whole chain in one rolled-back transaction, every refusal made by the database).

| ID | Link in the chain | Domain-code assertion | SQL assertion (`m30-growth.sql`) |
| --- | --- | --- | --- |
| G1 | Signal | only k-anonymous (k = 5), connected-source cells survive; the verb schema refuses anything carrying identity | a user-derived signal below k and a signal from an unconnected source are refused; a replay with the same key is idempotent |
| G2 | Demand Object | the same demand in different words normalises to one object; different dimensions stay separate; unknown stays unknown | the demand object is normalised and deduplicated in the database |
| G3 | Score | explainable and deterministic; every term cites observations; nothing observed is an unknown priority, not zero; exclusions are sorted (fixed during M30) | three malformed score breakdowns are refused by `growth_api_set_score` |
| G4 | Decision | cites the observation ids that support it; the schema refuses what the log must not hold | a decision without evidence, and a `hold` without a reason, are refused; decisions and their evidence rows are append-only |
| G5 | Authority asset | the Career Question is compiled from the framework with the demand as a cited fact; planner create / update / skip; the utility gate; claim trace | `authority_persist_asset` refuses an untraced claim, an unsourced asset and a trace to an undeclared fact; a duplicate Career Question for the same entity is refused; an unknown decision id is refused (foreign key) |
| G6 | Providia Today | the edition is compiled from traced items; a day with nothing to report says so instead of inventing news | re-recording a day keeps one edition; an edition pointing at an unapproved version is refused (`today:version_not_approved`); a "no news" edition that claims items is refused by a table check |
| G7 | Distribution | channel-native derivatives with idempotency keys; the worker run twice and concurrently sends exactly once per key | idempotent enqueue; a job that was not claimed cannot be completed (`distribution:not_claimed`) |
| G7b | Failure, retry, dead letter | bounded retries with backoff; a failed attempt never counts as a send; a dead letter is never retried automatically; an indeterminate result is not marked sent | a requeue needs a reason (`distribution:reason_required`); failure, retry and dead-letter transitions are stepped through in SQL |
| G8 | Result recorded | `sent` only when a provider accepted it; an export is not a send; the stored result says exactly what happened | the stored outcome is what `distribution_complete` recorded |
| G9 | Measurement and learning | a winner whose guardrail is breached can only be stopped; the decision and learning are recorded and cite the same observation ids; the learned model keeps the lesson | shipping a guardrail-breached winner and extending without an override reason are refused; `experiment_decisions` is append-only; a run checkpoint for a step not in the plan is refused |

Real sending is not verified (see "NOT verifiable").

## Machine discovery

File: `tests/unit/m30-discovery.spec.ts`. One representative each of opportunity, career, skill, course and path, taken from the real index (`getPublicIndex()`), through the real entity sitemap builder, public API handler (`handleApiRequest`), `jsonLdFor` and the repository's JSON-LD validator. Route existence is checked against `BUILT_PAGE_ROUTES`; the 404 case uses `liveSwitch("path")`.

| Assertion | Test |
| --- | --- |
| The index has every representative type with a real, indexable page | "the real index carries every representative type, with a real, indexable page for each" |
| Canonical: stable id and one canonical URL in one form (origin equality; the production origin is https) | "CANONICAL: ..." |
| Machine-readable: a public API item each, and JSON-LD the validator accepts (or none, where the page is shared) | "MACHINE-READABLE: ..." |
| Semantically connected: every relationship target exists; targets that own a page are in the sitemap | "SEMANTICALLY CONNECTED: ..." |
| Source-aware: provenance references an official source (opportunity) or states an explicit authored-framework basis (curriculum) | "SOURCE-AWARE: ..." |
| Freshness-aware: `updatedAt` present with its basis, from content and never from the build date | "FRESHNESS-AWARE: ..." |
| Sitemap: each listed in exactly one entity sitemap with a content-derived `lastmod` | "SITEMAP: ..." |

## Regression gates (M1 to M10 preserved)

File: `tests/unit/m30-regression.spec.ts` (15 tests). None of these weakens an existing test; they sit beside them.

| Gate | What it holds |
| --- | --- |
| Identity | every record's stored identity equals the derived one over the whole real catalogue, ids are unique, a programme has exactly one provider; identity does not move when display fields change |
| Unknown stays unknown | with any rule "cannot-tell" the answer is never "eligible", over every real opportunity and four profiles; no country or level means nothing is eligible; the career eligibility rule keeps the same behaviour |
| No probability | outputs of every intelligence function over the real catalogue carry no probability-like key; the career overview says in words that readiness is not a hiring probability |
| Plus is neutral | flipping free to plus changes no output; toggling `sponsored` changes no priority, eligibility or search order; a source guard shows no truth-bearing module reads the plan or a Plus flag |
| Payments | server-side kobo price, signature verification only with the right key, Providia-owned references (the payments files themselves untouched) |
| Fixes made in M30 | the three defects below, each with a test |

## Defects found and fixed by M30

Each was found by the journey, fixed minimally in another workstream's file, and has a regression test in `m30-regression.spec.ts`.

1. **Course completion was recorded too late** (`src/lib/learn/service.ts`, `src/app/api/mastery/review/[id]/route.ts`). A project accepted after the assessment did not record the completion row until a certificate was requested, so the Twin and `courseStatus` showed the course as not completed. Fix: `recordCompletionIfComplete`; `courseStatus` heals on read; the review route calls it after a course project is accepted.
2. **Twin copy used wrong plurals** (`src/domain/twin/assemble.ts`, `src/domain/twin/actions.ts`): "matchs", "daies". Fix: a correct `plural()`.
3. **Growth score exclusions depended on input order** (`src/domain/growth/score.ts`): the same observations read in a different order produced a different breakdown. Fix: exclusions sorted by observation id.

## Known gaps (stated, not hidden)

- The `learn_verify_completion` project flag is a caller-trusted input (service role only). The service derives it from accepted artifacts; the store itself will believe a caller that passes `true`.
- No real catalogue record has a `career` block, so step 25 uses a labelled synthetic clone.
- The Career NBA can recommend a prerequisite course outside the mapped path (observed in step 10).
- Application-layer stores are in memory in the journey; the Supabase store adapters are not exercised against the rehearsal database by M30.
- Everything in "NOT verifiable here".
