# Providia Learn (M14 application)

Learn is a product, not a content page: a catalogue of versioned courses, a lesson reader, server-authoritative progress, a server-scored
assessment, completion, and truthful certificates that feed the career evidence ledger. Courses are authored separately
(`content/courses/<slug>.json`, schema and audit in `src/domain/learn/course.ts`); this document covers the application around them.
Nothing here depends on any particular course or slug.

## Rules this code enforces

1. **The server decides.** A lesson is complete only when the learner submitted checkpoint answers and the server scored them at or above
   0.6 (`LESSON_PASS_THRESHOLD`, mirrored in migration 0050 and kept equal by a unit test). The browser can only send the choices it made;
   there is no endpoint, parameter or column that accepts "completed = true".
2. **The key never leaves the server before grading.** Pages and APIs serve questions and choices only (`checkpointForDisplay`,
   `serveItems`). Explanations and answers appear after submission. For lesson checkpoints, a question you got wrong does not reveal its
   answer until the lesson is passed, so retries cannot harvest the key. For the assessment, answers and explanations appear only after the
   attempt is graded, and grading is final. The key is not stored in the database at all.
3. **Versions.** A course version is registered once (`learn_course_versions`: lesson ids, pass mark, skills, content hash). Enrollment,
   progress, attempts, completion and certificates all carry (slug, version). Completing 1.0.0 gives nothing for 1.1.0; the new version
   starts fresh. Content edited without a version bump is refused (`version-drift`) rather than silently graded.
4. **AI never decides anything here.** Scoring, completion and certificates are deterministic server code and SQL. There is no AI call in Learn.
5. **Unknown stays unknown.** If the Mastery project status cannot be read, a project-required course is not complete. If the account service
   is not configured, the UI says tracking is unavailable instead of pretending.

## Decisions

- **Lesson text is public.** Every lesson, the course overview and the catalogue are readable without an account. Tracking, scored
  checkpoints, the assessment and certificates need sign-in.
- **Zero-JavaScript forms.** Checkpoint, assessment, enrol, issue and consent are plain HTML form posts to the API (303 back to the page);
  the same endpoints accept JSON. Lesson pages ship no client component of their own.
- **Real 404s.** Unknown courses and lessons are rejected in layouts above the loading boundary so crawlers get HTTP 404, not a soft 404.
  The catalogue lives in a route group so its loading skeleton does not wrap those layouts.
- **Attempt limits.** 3 assessment attempts per course version per rolling 24 hours (an open attempt is reused, never duplicated; open
  attempts expire after 6 hours). 40 checkpoint submissions per 10 minutes per learner.
- **Choice order** is shuffled per attempt from a stored 128-bit seed (`permutation(seed, itemId, 4)`); grading re-derives the same
  permutation, so it is deterministic. The item order is shuffled too.
- **Learning sessions** record when a learner was active and which lessons they opened (30 minute idle gap starts a new session). They do
  not claim time on task, because a background tab is indistinguishable from reading.

## Evidence (M14.7)

Through `recordEvidence` (authority `system`) only, idempotent via the ledger's unique index:

| Event | Evidence | Rule |
| --- | --- | --- |
| Every lesson passed | `lesson_completed` for each of the course's skills | recorded only once all lessons are passed, source `learn:<slug>@<version>:lessons` |
| Assessment passed overall (>= pass mark) | `assessment_passed` per skill | only skills where the learner answered at least 2 of the skill's items and scored at least the pass mark over all of that skill's items; source `learn:<slug>@<version>:assessment` |

Learn never records `project_accepted`, `simulation_passed`, `exercise_completed` or `external_validated`. Self-check exercises create no
evidence. `src/lib/learn/career-hook.ts` reports per skill what changed (recorded or not, level before and after, computed from the ledger).
A ledger outage never loses progress: the write is retried on the next lesson or assessment event.

## Completion and certificates (M14.6)

Completion = every lesson passed + assessment >= pass mark + (only if `completion.projectRequired`) an accepted project. The database
recomputes it from its own tables in `learn_verify_completion`; `learn_issue_certificate` calls it and raises `not_complete` otherwise, so
neither a client nor application code can forge a certificate. Issuance is idempotent (one certificate per user, course, version).

A certificate holds learner name, course, course version, completion date, skills (labelled `assessed` only for per-skill passes, otherwise
`covered`), a unique id `PVD-XXXX-XXXX-XXXX` (60 random bits from the database CSPRNG, alphabet without 0/1/I/L/O/U) and a status. The
public page `/verify/<id>` shows course, version, dates and status; the name only if the learner opted in (off by default); never the
revocation reason. It states what the certificate is not: not an accreditation, not a licence or regulated qualification, not a statement
of job qualification, no mastery claim beyond what was assessed. Revocation is admin-only, needs a reason of at least 10 characters and
writes an append-only audit row; a revoked certificate cannot be reinstated.

## Surfaces

| Route | What |
| --- | --- |
| `/learn` | Catalogue: filters (school, cluster, level), search (`q`), 12 per page, server-side, thin cards |
| `/learn/<slug>` | Overview: outcomes, audience, prerequisites, curriculum, skills, roles, assessment, project, completion, references; Course JSON-LD (Providia as provider, no accreditation, no `hasCourseInstance`, no ratings) |
| `/learn/<slug>/<lessonId>` | Lesson reader: objectives, idea, example, worked example, misconception, exercise (self-check), checkpoint, recap, previous/next, outline |
| `/app/learn` | My learning: courses in progress with resume, certificates |
| `/app/learn/<slug>/assessment` | Start/resume an attempt, submit, review graded attempts |
| `/app/learn/<slug>/certificate` | Requirements, issue, view, name-consent switch (`?v=<version>` for earlier versions) |
| `/verify/<id>` | Public verification |
| `GET/POST /api/learn/progress`, `/assessment`, `/certificate`; `POST /api/learn/certificate/revoke` | JSON or form |

## Database (migrations 0050 to 0053)

`learn_course_versions`, `learn_enrollments`, `learn_lesson_progress`, `learn_rate_events` (0050); `learn_learning_sessions` (0051);
`learn_assessment_attempts`, `learn_assessment_answers` (0052); `learn_course_completions`, `learn_course_certificates`,
`learn_certificate_revocations` (0053). RLS on all; learners can select only their own rows; no client insert, update or delete; every write
goes through a `security definer` function executable by the service role only. Graded attempts, answers, revocations and certificate
identity are immutable by trigger. Tests: `tests/sql/learn-core.sql`.

## Testing

- `npx playwright test --project=unit tests/unit/learn-*.spec.ts` (118 tests): scoring, adversarial payloads, shuffling and key secrecy,
  per-skill rule, completion, evidence intents, certificates, catalogue, Markdown rendering, service logic with an in-memory store
  (`tests/fixtures/courses/fake-store.ts`), and a static contract check of the Supabase store against the migrations.
- SQL: `REHEARSAL_DB=<name> PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh`.
- End to end: `LEARN_FIXTURE_DIR=tests/fixtures/courses npm run dev`, then
  `PW_BASE_URL=http://localhost:3000 npx playwright test tests/learn-reader.spec.ts`. `LEARN_FIXTURE_DIR` loads the schema-valid fixture course;
  it must never be set in production.

## Known limits

- Signed-in screens (enrol, checkpoint submit, assessment, certificate) need Supabase and the service key; they are verified through the
  service-level tests and the SQL tests, not in a browser, in builds without accounts.
- No admin screen for revocation yet (API only). No email on certificate issue.
- A learner on an older course version keeps that version's record; the new version starts fresh (stated in the UI).
- The Mastery project seam (`learn_accepted_projects`) is defined but not yet provided; see `docs/integration/learn.md`.
