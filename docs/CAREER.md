# Career Intelligence (M13) and the career feedback loop (M14.7)

Career Intelligence turns a goal into a plan the learner can check. It compares the learner's recorded evidence with what a role asks for, shows where they stand and why, and recommends the next step. It is not a personality quiz, it does not guess, and it never claims a hiring probability.

The domain rules were built earlier and are reused unchanged: `src/domain/career/{types,evidence,graph,registry,diagnosis}.ts`, the four authored frameworks in `src/domain/career/verticals/`, and the evidence ledger (migration 0045, `src/lib/career/evidence-server.ts`). This workstream adds the application around them.

## Principles that are enforced, not just stated

- **Readiness is never a hiring probability.** The UI says so beside the label (`READINESS_DISCLAIMER`), says what coverage means (`COVERAGE_MEANING`) and what unknown means (`UNKNOWN_MEANING`). There is no score, rank or percentage anywhere that predicts an outcome.
- **Unknown stays unknown.** A skill with no evidence is "Unknown" and the page says that is not a judgement. A learner with no goal gets first-run guidance, not a made-up dashboard. A role no longer in the framework is kept and shown as such, never diagnosed.
- **Claims are Claimed.** `declare_skill` can only ever reach the lowest level. The UI shows "Claimed" and lists what would verify the claim (an assessment, a project or simulation), or says plainly when none exists yet.
- **Nothing is silently ignored.** Every evidence record for a role skill is listed with what that kind proves and does not prove. A record whose authority cannot vouch for its kind is shown as "Not counted". Evidence on skills outside the role is listed too.
- **AI decides nothing.** There is no model call anywhere in this workstream. Diagnosis, next best action, gaps, the learning path, snapshots and deltas are deterministic.
- **No invented content.** Courses are recommended only when the course file exists and passes the course schema (`loadCourses` skips invalid files). With no published course, the next action says "No published course teaches this skill yet" instead of inventing one. Related opportunities are labelled "Related by field" and never as eligibility or fit.

## What the learner sees

| Page | Purpose |
|---|---|
| `/app/career` | Overview for the primary goal: readiness label and coverage with their meaning, "why this label", next best action with its "because" reasons and queue, what changed since last time, gaps by impact, skill map, evidence map, learning path, related opportunities. First-run guidance when there is no goal. |
| `/app/career/roles` | Role chooser grouped by school (AI & Emerging Technology first), with each framework's honest basis. |
| `/app/career/roles/[roleId]` | A role's requirements with the reason for each, the path mapped to it, and the structured goal form (target role, seniority, geography, work style, time horizon, constraints). |
| `/app/career/goals` | The learner's goals: edit, make primary, archive. |
| `/app/career/progress` | Stored snapshot timeline and the latest delta. |

All pages are server components. There are no client components in this workstream: forms are plain HTML posts to the API (303 back to the page), so the pages work without JavaScript and add no bundle. Role browsing works for everyone; personal views need an account and say so otherwise.

### Gap kinds

Every unmet requirement is exactly one of: **unknown** (no evidence), **claimed only** (self-declared, no assessment or accepted work), **learning gap** (started, below assessed), **proof gap** (assessed, the role expects accepted work). Gaps are ordered by the domain's own impact order (core before important before supporting, foundations first) and each carries why it ranks there, what the role does with the skill, unmet prerequisites, the courses that teach it (with the highest level each can establish) and the Mastery projects, simulations and assessments for it.

### Learning path

`src/lib/career/learning-path.ts`. Among paths in `content/paths` whose `roles` include the role, the one whose `skillsGained` cover the most role requirement weight is chosen (ties: shorter, then id); the others are listed as "also mapped". A step is "covered" when every skill its course teaches has reached the level that course can establish, capped at "assessed". This is about evidence, not course-completion records (Learn owns those), and the UI says so. The next course is the first uncovered, published, required step; optional steps are suggested only once required steps are covered or unavailable. A step whose course is not published is marked "Course not published yet".

### Related opportunities

`src/lib/career/opportunity-link.ts` exports `relatedOpportunities(role, { today, limit?, source? })`. Today it matches the role's field of work against the `fields` and `type` the opportunity catalogue already records, drops expired and scam-flagged listings, ignores the catch-all field "any", and returns an empty list with the reason when no honest link exists (for example freelancer roles). Result shape: `{ basis: "Related by field", note, items[], total, emptyReason }`. The launch workstream can deepen the matching behind the same function and shape.

## Data

- `career_goals` (0045, own-row RLS) holds structured goals. Migration `0047` adds atomic SECURITY INVOKER functions `save_career_goal`, `set_primary_career_goal`, `archive_career_goal`, which keep "at most one primary active goal, never an archived primary, and a learner with active goals has a primary". They run as the signed-in user, so RLS applies. The pure functions `applySave/applySetPrimary/applyArchive` in `src/lib/career/goals.ts` are the executable specification and are tested over 400 random sequences. Goals are archived, never deleted, so history keeps its goal.
- `career_snapshots` (0046, append-only, own-read RLS). Columns: user, goal, role, label, coverage, met/gap/unknown counts, next best action kind and skill, per-skill levels of the role's requirements (compact JSON), framework version, state hash, computed_at. Written only by `record_career_snapshot` (service role), which refuses a goal that is not the user's and skips a write when the latest snapshot for the goal has the same state hash. A snapshot is derived, never a source of truth: the ledger stays the only place skill state lives.

## The feedback loop

`src/lib/career/recompute.ts`: `recomputeCareer(userId)` loads the primary goal, recomputes the diagnosis and next best action with the same domain functions the page uses, appends a snapshot if the state changed, and returns the delta against the previous snapshot. `recomputeCareerSafely` never throws (the evidence is already stored when it runs). The delta (`src/lib/career/snapshot.ts`) reports label change, coverage change, skills that moved up (or down if the framework changed), requirements newly met and a changed next best action, in plain sentences.

Triggers:

1. After Learn records evidence: `withCareerRecompute(ledgerRecorder)` wraps Learn's recorder.
2. After Mastery records evidence: the `onMasteryEvidenceChanged` listener, via `registerCareerFeedbackLoop()` in `src/lib/career/register.ts`, or the direct call described in `docs/integration/career.md`.
3. After any goal change and after declaring a skill (the API routes).
4. On read: loading the overview persists the live state (idempotent), so history stays correct even if a hook has not fired.

`summarizeCareerState(userId)` (`src/lib/career/state.ts`) returns goal, label, coverage, gaps, next best action, the last delta and the last snapshot time for the Career Twin and other workstreams. The `userId` must come from an authenticated session or a trusted server event.

## API

All JSON or plain form posts; never cached; same-origin enforced on writes; 401 signed out; 503 when accounts are not configured.

| Route | Behaviour |
|---|---|
| `GET /api/career/overview[?roles=1]` | The full view model for the primary goal; `roles=1` adds the role catalogue. |
| `GET /api/career/goals` | The learner's active goals. |
| `POST /api/career/goals` | `{roleId, seniority?, geography?, horizonMonths?, workStyle?, constraints?, makePrimary?}` saves a goal for a role (updates the existing active goal for that role). Also `{action: "make_primary" \| "archive", goalId}`. |
| `PATCH /api/career/goals` | `{goalId, ...fields, makePrimary?}` merges fields into one goal; or the same actions. |
| `POST /api/career/declare-skill` | `{skill}` records a claim. Response states it is Claimed only and what would verify it. |
| `GET /api/career/changes` | The delta and the stored timeline for the primary goal. |

Security: the learner id comes only from the authenticated session; bodies are validated with strict zod schemas (a `userId`, `isPrimary` or `archivedAt` key is a 400, not ignored); goal writes run through the learner's own session client so another learner's goal id is a 404 indistinguishable from a missing one; the service role is used only for the evidence read and the snapshot append, both scoped to the authenticated id.

## Tests

- `tests/unit/career-app-goals.spec.ts`: input validation, mass assignment, one-primary rules including a randomised invariant check.
- `tests/unit/career-app-overview.spec.ts`: readiness, gap kinds and order, claims, ignored evidence, recommendations, first run, every school.
- `tests/unit/career-app-path.spec.ts`: path choice and remaining-step logic.
- `tests/unit/career-app-opportunity.spec.ts`: opportunity link honesty, including against the live catalogue.
- `tests/unit/career-app-recompute.spec.ts`: recompute, idempotence, deltas, hooks that never break the learner, `summarizeCareerState`.
- `tests/unit/career-app-api.spec.ts`: auth, availability, cross-site refusal, validation, IDOR across goals, snapshots, evidence and declare-skill.
- `tests/unit/career-app-render.spec.ts` (with `career-app-render.script.ts`): server-renders every component from the real view model. It runs the script through tsx (used if installed, otherwise fetched with `npx`) because Playwright's own transform treats JSX specially; if tsx cannot run, the suite is skipped with the reason.
- `tests/sql/career-snapshots.sql`: goal functions and snapshot table: RLS, append-only, server-only writes, dedupe, cross-user refusal.
- `tests/career-app.spec.ts`: browser tests of the pages (see the file header for its exact scope).

## Not done, said plainly

- The personal views have not been looked at in a browser with a real signed-in account: the repository has no way to mint a test session, and the e2e harness seeds local demo state without Supabase. They are covered by the view-model, render and API tests, and the browser spec covers the no-account state (including axe on four pages). Run the app with Supabase environment variables to see them.
- `content/courses` held no course files when this was written (only `_matrix`), so with the repository as it stands every gap says no course exists yet. The recommendation, path and next-action logic is tested with fixture courses and will light up as courses are authored.
- The opportunity link matches by field and type only. It does not use Passport, eligibility or location; that is for the launch workstream.
- Constraints, geography and work style are stored and shown but do not change any recommendation. They are not used for ranking because no honest rule for that exists yet.
- Snapshots are stored per goal, so switching the primary goal starts a fresh history for the new goal (the old one is kept).
