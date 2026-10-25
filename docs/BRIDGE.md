# Integration bridge (Learn, Mastery, Lecturer, Passport)

The four earlier workstreams were built apart and left seams. This closes them. Nothing here adds a competing store: course projects are mastery submissions, accepted work is ledger evidence, the Passport section is a read model.

## 1. Course projects and simulations are real tasks

Every course file has `project` (brief, deliverables, rubric, skills) and some have `simulation`. They are now mastery task kinds `course_project` and `course_simulation`.

| What | Where |
|---|---|
| Pure builder: course -> mastery rubric, task id, sanitiser | `src/domain/mastery/course-tasks.ts` |
| Task resolution from the course file | `courseTaskFor`, `taskForView` in `src/lib/mastery/content.ts` |
| Submit (enrolment gate, sanitise, evaluate) | `submitCourseWork` in `src/lib/mastery/course.ts`, called by `POST /api/mastery/submissions` with `taskKind: "course_project" \| "course_simulation"` |
| Learner page | `/app/proof/courses/<slug>/project` and `/simulation` |
| Reviewer queue | the existing `/app/proof/review`; items now carry the deliverable prompts |

**Version binding.** The task id is `<slug>-<major>-<minor>-<patch>`, the rubric version is the course version, and the server uses the current course file; the client cannot choose a version (a stated version that is not current is a 409). The learner must be enrolled in that exact version. The per-task revision chain and the "already accepted" rule therefore apply per version: acceptance for 1.0.0 counts for nothing in 1.1.0, and 1.1.0 can be submitted afresh. The database repeats the rule (migration 0059: a course task id must end with its version).

**How a course rubric is evaluated.** Course rubrics are free-form (excellent / adequate / insufficient text), so no ground-truth check can honestly be built from them. The mastery rubric built here has:

- *Required structural checks*: one answer per deliverable (or simulation task); each at least 60 words (40 for simulation tasks) and at least 35 (25) different words; no two answers identical. Optional link check (advisory). These prove effort and completeness only, and none is flagged `independent`.
- *Judged criteria*: one per course criterion, with the course's own excellent / adequate / insufficient text as the descriptor, minimum score 0.5 and weighted mean 0.65. An AI evaluator may propose scores; a proposal is untrusted (zod-parsed, clamped, filtered to known criteria).
- Keyword checks per deliverable were deliberately not generated: deliverables are free prose, so keyword presence would be brittle and gameable, and would look more rigorous than it is.

The existing policy (`docs/MASTERY.md`) then does the rest. Because there is no independent check, **rubric authority is impossible for a course task**. The outcomes are:

| Situation | Outcome |
|---|---|
| a required structural check failed | `needs_revision` (the AI is not called) |
| structural checks pass, AI proposal below the minimums | `needs_revision`; the learner may ask for a human review |
| structural checks pass, AI proposal good or missing | `pending_review`, queued for a person |
| a reviewer (not the learner) approves with scores meeting every minimum | `accepted`, authority `reviewer` |
| reviewer revise / reject | `needs_revision` / `rejected` |

Acceptance records `project_accepted` (`course_project`) or `simulation_passed` (`course_simulation`) with authority `reviewer`, for each of `course.project.skills` (a simulation has no skill list of its own, so it uses the project's), keyed `submission:<id>` with the course slug and version on the row. Replays, retries and healing never duplicate a row. A course skill whose `upTo` is below `demonstrated` still receives `demonstrated` evidence if the course lists it under `project.skills`; the course author decides that list.

**What an accepted course project proves.** That a person who is not the learner read the work and judged it to meet the course's own rubric at that version. It does not prove: the work is unaided (not proctored); the content is correct against ground truth (nothing automated verifies it); an AI judged it (an AI score is only a proposal); anything about an employer's or school's standard. These statements are shown to the learner on every result (`COURSE_TASK_NOT_PROVEN`). Reviewer capacity is the bottleneck by design: without reviewers, course projects stay `pending_review` and nothing is recorded.

**Retired versions.** Only the current course file exists. When a course moves to a newer version, a submission against the old version can still be displayed (status and reasons, with a "retired" title) and still counts toward the old version's completion, but it cannot be evaluated, reviewed or resubmitted. A submission that was still `pending_review` when the version changed is stranded: the learner must submit against the new version.

## 2. `learn_accepted_projects` (migrations 0054 and 0059)

Learn's `isProjectAccepted` reads `learn_accepted_projects (user_id, course_slug, course_version, submission_id, authority, accepted_at)`.

- `0054` runs before the mastery tables exist (0055 to 0058), so it can only define the seam's shape: an empty, correctly typed view. That is the same answer the app already assumed when the view was missing ("no accepted projects").
- `0059` replaces it (`create or replace`, same columns) with the real definition over `mastery_submissions` and `mastery_evaluations`: an accepted decision on a `course_project` submission whose `task_id` ends with its `task_version`. Nothing is copied. It is service-role only.
- `0059` also widens `mastery_submissions.task_kind` and adds the "task id carries the version" check.

A certificate flow test (unit, with the in-memory stores, and SQL) proves a project-required course stays incomplete until a person accepts the project, then completes and certifies, and that 1.0.0 acceptance does not complete 1.1.0.

Note: `learn_verify_completion` still takes `p_project_accepted` from the application (service role only); it does not re-read the view itself. Changing that is a Learn migration (0053) and was out of scope here.

## 3. Lecturer wiring

`src/lib/lecturer/state.ts` now implements the state port from the Learn tables, through a read port (`src/lib/learn/lecturer-reads.ts`, select only, so the lecturer's own modules still name no Learn table and `lecturer-boundary.spec.ts` stays true):

- `completedLessonIds`: passed lessons of the course's current version.
- `attemptSummary`: correct / total per skill for the latest graded attempt of the current version; counts only, no item ids, text or answers. No graded attempt is an empty list; a failed read is `null` (unknown).
- `attemptStatus`: live while **any** assessment attempt of the course is open, in any version and of any age (an open attempt can still be submitted). If the status cannot be read the answer is `{live: true, known: false}`: unknown is treated as restricted. A wrong "not live" leaks answers; a wrong "live" refuses one question.

`<LecturerPanel>` is mounted on the lesson page (a client island inside the sidebar, signed-in learners only; the page stays server-rendered) and on the assessment page with `surface="assessment"` (shows the notice, sends nothing). Tests prove that during a live attempt every surface (lesson, project, assessment) and every mode gets a refusal with no model call and no quota spent.

## 4. Passport proof

`PassportEvidenceItem["source"]` includes `"mastery"`. `ApplicationPassportView` renders `<ProofOfSkill>` ("Proof of skill"), which fetches `GET /api/mastery/proof` for the signed-in owner and lists `passportItems`. It keeps them in component state only: no second document store, not counted in the ready / missing / review totals, and the section says it is private and not an external credential. Accepted course projects and simulations appear alongside the authored mastery tasks.

## 5. One hook for evidence changes

`src/lib/bridge/hooks.ts` holds two listener channels (`mastery`, `learn`) on `globalThis`, so a registration made at server start is seen by every route bundle. Both fire only after the ledger write succeeded, only for skills that gained a new row, and a failing listener is swallowed. Mastery fires after `project_accepted`, `simulation_passed` and `assessment_passed`; Learn's `ledgerRecorder` fires after `lesson_completed` and `assessment_passed`. `registerEvidenceHooks` (`src/lib/bridge/register.ts`) attaches one listener to both and is idempotent. The one line to add is in `docs/integration/bridge.md`.

## Tests

- `tests/unit/bridge-course-tasks.spec.ts`: builder, structural checks, sanitiser, policy over course rubrics.
- `tests/unit/bridge-course-service.spec.ts`: adversarial service tests (self acceptance, forged outcome, AI-only, replays, version binding, enrolment, retired tasks).
- `tests/unit/bridge-integration.spec.ts`: learn <-> mastery <-> evidence certificate flow, hooks, Passport items.
- `tests/unit/bridge-lecturer.spec.ts`: state port and integrity during a live attempt.
- `tests/unit/bridge-contract.spec.ts`: static contracts between code and migrations.
- `tests/sql/bridge-course-projects.sql`: 0054 / 0059 on a fresh database.

## Not done

- No browser (Playwright e2e) run of the new pages; they are type-checked, linted and covered through the service and contract tests.
- Reviewer throughput: a course project cannot be accepted without a person. There is no reviewer assignment, SLA or notification.
- Old-version submissions cannot be reviewed once the course version moves on (no archive of old course files).
- `learn_verify_completion` trusts the application's project flag (see above).
- Simulations are submitted and reviewed but do not gate course completion (the course schema has no `simulationRequired`).
