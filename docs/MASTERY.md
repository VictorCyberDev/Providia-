# Mastery and proof (M15)

Completion is not mastery. This workstream is the evidence layer between learning and the Passport: assessments, projects and work simulations produce evaluated artifacts, and only artifacts that satisfy explicit rules become learner evidence.

Everything here is deterministic server logic. AI may propose a score and write feedback. It never decides what counts as evidence.

## The learner journey (AI & Automation reference)

learning (courses, Learn workstream) -> assessment (`/app/proof/assessments/<id>`) -> project or simulation (`/app/proof/simulations/<id>`, `/app/proof/projects/<id>`) -> evaluated artifact (`/app/proof/submissions/<id>`) -> evidence row in the ledger (migration 0045) -> Passport item and explicit evidence states (`/api/mastery/proof`) -> revised readiness (career domain recomputes after the evidence-changed hook).

## Evidence states (never `skill = true`)

A skill has a set of states, each justified by valid ledger evidence (`src/domain/mastery/states.ts`):

| State | Ledger kind | Established by |
|---|---|---|
| self-declared | `self_declared` | the learner's own claim |
| course-completed | `lesson_completed`, `exercise_completed` | system, from course activity |
| assessed | `assessment_passed` | the deterministic scorer, authority `system` |
| project-demonstrated | `project_accepted` | the acceptance policy below, authority `rubric` or `reviewer` |
| simulation-demonstrated | `simulation_passed` | the acceptance policy below |
| independently-validated | `external_validated` | an external credential or reviewer validation (not produced by this workstream) |

Having a stronger state never implies or erases a weaker one. No evidence is "unknown", not "no".

## Assessments

`src/domain/mastery/scorer.ts` is a pure module (no I/O, no AI, no clock). Item types: single choice, multi-select (exact set), ordering, numeric with absolute tolerance, short answer (normalised exact match or regex). Malformed answers score zero and never throw. Answer keys and explanations exist only on the server definition; `publicAssessment` is what a browser gets. Learn may adopt `scoreAssessment(def, answers)` as is.

`POST /api/mastery/assessments/<id>/attempt` scores on the server, stores an immutable attempt row, and on a pass records `assessment_passed` (authority `system`, source `assessment:<id>@<version>`, so a replay adds nothing). Attempts are limited to 5 per assessment per learner per day. Explanations are returned only for questions answered wrongly, after scoring.

## Projects and simulations: how acceptance works

A submission is one immutable row. A resubmission is a new row linked to the previous one; earlier rows are never edited. Identical content from the same learner for the same task is a replay and returns the existing row.

Every submission is evaluated by a rubric (`src/domain/mastery/rubric.ts`) with two kinds of criteria.

**Deterministic checks**, computed by server code over the submission: required headings present, minimum words, regular expressions, numeric answers against values computed from the supplied data, answer maps against expected maps (test-case style), JSON structure rules (`json_assert`), internal consistency of reported counts (`ratio_consistent`), valid public https links. A check is `required` (hard) or advisory. A check may be flagged `independent`: it verifies a property of the work itself against ground truth or a structural rule, not mere presence or length. The schema refuses an independent check that is only effort (sections, word count, links) or that is not required.

**Judged criteria**, scored 0 to 1 by a human reviewer or by an AI evaluator. An AI score is a proposal. It is parsed with zod, filtered to known criteria, clamped to [0,1], and a missing or unusable answer means "no proposal".

The policy (`src/domain/mastery/policy.ts`) is a pure function of the stored signals:

1. Any required check failed, or the rubric has no required checks: `needs_revision`. A reviewer or model cannot override this. The AI is not even called.
2. A human reviewer (never the learner) verdict `reject` gives `rejected`; `revise` gives `needs_revision`.
3. Reviewer `approve`: accepted with **reviewer** authority, only if the reviewer's own scores meet every judged minimum and the weighted mean threshold. Approval cannot override the rubric.
4. Otherwise (no reviewer verdict), accepted with **rubric** authority only if ALL of: every required check passed; every judged criterion has a proposed score at or above its minimum; their weighted mean meets the rubric threshold; and every `independent` check passed, with at least one existing. This is the "second independent signal" for `demonstrated`.
5. Hard checks pass but there is no usable proposal, or the rubric has no independent check: `pending_review`. A person decides. AI-only never accepts.
6. Proposed scores below threshold: `needs_revision`. The learner may ask for a human review, which routes the work to the queue and never raises a score.

Evidence is written only by `submitWork` / `reviewSubmission` in `src/lib/mastery/service.ts`, only through `recordEvidence` (`src/lib/career/evidence-server.ts`), and only after a stored decision row says `accepted`. The evidence authority is the one that actually vouched (`rubric` or `reviewer`). Kinds: `project_accepted` for projects, `simulation_passed` for simulations. Evidence is keyed `submission:<id>`, so replays, retries and healing after a crash between the decision and the write never duplicate a row.

The database repeats the key rules so a bug in application code cannot forge acceptance (trigger `mastery_evaluation_guard`, migration 0056): an accepted decision needs a deterministic row with hard checks passed; reviewer authority needs a reviewer approval row from someone other than the owner; rubric authority needs `independent_passed`; an accepted decision is final; evaluation rows are append-only; reviewer rows by the owner are refused.

### Reviewer queue

`GET /api/mastery/review` lists submissions whose latest decision is `pending_review`; `POST /api/mastery/review/<id>` records `{decision, scores, note}`. Both use `adminOnly` (`src/lib/admin-server.ts`, accounts in `ADMIN_EMAILS`). The reviewer id comes from the verified session. Revise and reject require a written reason (at least 10 characters). A task whose rubric version changed after submission cannot be reviewed against the new rubric.

### Authored tasks

Seven work simulations in `content/simulations/` (all data synthetic and labelled): diagnose and automate an invoice process; AI workflow for support triage; evaluate an LLM answer system for faithfulness; build and check a RAG pipeline; safe tool-using agent workflow; investigate a data problem; write an AI feature specification. Two projects in `content/simulations/projects/` and two assessments in `content/simulations/assessments/`. Five simulations and the RAG project have independent checks and can be accepted with rubric authority. The AI feature specification simulation and the feature-spec project have none, by design: a document's quality cannot be proven by an automated check, so only a human reviewer accepts them.

A unit test proves every authored rubric is satisfiable by correct work and that wrong answers to the verifiable parts are rejected.

## What this does and does not prove

Acceptance does not prove:

- that you did the work unaided: submissions are not proctored;
- that you can repeat it on other inputs, under time pressure, or in a job;
- anything about an employer's or school's own standard: this is Providia's rubric, not an external credential;
- for rubric authority, that the narrative parts are good: they were scored by a model whose score is only a proposal. The independent checks prove the verifiable parts (computed numbers, classifications, structure), not insight;
- for projects, that the linked code exists or runs: links are shown to reviewers and never fetched by the server (no SSRF surface). `ratio_consistent` proves the reported rate matches the reported counts, not that the evaluation was really run.

These statements are shown to the learner on every result.

Known limits of the design: a determined learner can copy a correct answer map from someone else (answers to computed questions are fixed per simulation version); rotating datasets per attempt is not implemented. Rubric authority is therefore the weakest accepted authority and is recorded as such; the ledger distinguishes `rubric` from `reviewer`.

## Privacy and files

Submissions are private: RLS lets a learner read only their own rows, reviewer identities are hidden from learners, and writes are service role only. Optional files (PDF, PNG, JPEG, text, Markdown, CSV, JSON, at most 5 MB, content checked against the claimed type) go to the private bucket `mastery-artifacts`, are named by the server under the learner's folder, and are reached only through 60 second signed URLs for the owner or an admin. Submissions send the learner's text to the evaluator provider (Groq, the same provider as `/api/ai`) only after hard checks pass; nothing is sent when no key is configured.

## Operating notes

- Evidence-changed hook: `onMasteryEvidenceChanged(listener)` in `src/lib/mastery/runtime.ts`. The career workstream registers readiness recomputation there (see docs/integration/mastery.md).
- Rubric or dataset changes require a new task version; old submissions keep the version they were evaluated under.
- Tests: `npx playwright test --project=unit tests/unit/mastery-*.spec.ts`; SQL: `tests/sql/mastery-proof.sql` through `scripts/rehearse-migrations.sh`.
