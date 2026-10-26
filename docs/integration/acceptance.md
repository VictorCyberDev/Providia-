# Integration notes: M30 acceptance

For the orchestrator. What M30 added, what it changed in other workstreams' files, and what is still to be done by someone with the access this environment lacked. See `docs/ACCEPTANCE_M30.md` and `docs/MILESTONES.md`.

## 1. Files M30 owns (new)

`tests/m30/world.ts`, `tests/unit/m30-journey.spec.ts`, `tests/unit/m30-growth.spec.ts`, `tests/unit/m30-discovery.spec.ts`, `tests/unit/m30-regression.spec.ts`, `tests/sql/m30-journey.sql`, `tests/sql/m30-growth.sql`, `docs/ACCEPTANCE_M30.md`, `docs/MILESTONES.md`, this file. No migration, route, page or dependency was added. The two SQL tests are picked up by `scripts/rehearse-migrations.sh` automatically (confirmed: `ok sql-test m30-growth.sql`, `ok sql-test m30-journey.sql`).

## 2. Changes made inside other workstreams' files (defects found by the journey)

Each is minimal and has a test in `tests/unit/m30-regression.spec.ts`. Review them as you would any cross-workstream change; none touches payments, billing, auth, RLS or a migration.

| File | Change | Why | Test |
| --- | --- | --- | --- |
| `src/lib/learn/service.ts` | new exported `recordCompletionIfComplete(deps, userId, course)`; `courseStatus` calls it when the course is complete and no certificate exists yet | A project accepted after the assessment did not record the completion row until a certificate was requested, so the Twin and the course status showed the course as not completed | "Learn: a project accepted AFTER the assessment records the course completion" |
| `src/app/api/mastery/review/[id]/route.ts` | after a reviewer accepts a `course_project`, look up the course and call `recordCompletionIfComplete(learnDeps(), sub.userId, course)`; two imports added | Same defect from the reviewer's side: acceptance is the moment the course becomes complete | "the review route records the completion after a course project is accepted (static contract)" |
| `src/domain/twin/assemble.ts`, `src/domain/twin/actions.ts` | `plural()` fixed ("opportunity" to "opportunities", "match" to "matches", "day" to "days"); exported from `assemble.ts` (re-exported by `index.ts`), a local copy in `actions.ts` to avoid a duplicate export | Twin copy read "matchs" and "daies" | "Twin copy: plurals are English" |
| `src/domain/growth/score.ts` | `excluded` is sorted by `observationId` before it is returned | The score breakdown depended on the order the observations were read in, so the same inputs could give a different breakdown | "Growth score: the breakdown is identical whatever order the observations were read in" |

Not touched, as instructed: `content/`, `src/lib/paystack.ts`, `src/lib/payments.ts`, `src/app/api/pay/**`, billing migrations.

## 3. Verification state

Run on the final tree in this worktree (branch `ws/acceptance`):

- `NEXT_PUBLIC_DEMO_MODE=1 npx playwright test --project=unit`: 1880 passed, 7 skipped (baseline 1817 passed, 7 skipped; the difference is the 63 M30 tests).
- `REHEARSAL_DB=m30_acceptance PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh`: "REHEARSAL PASSED: 92 migrations applied to a fresh database", every SQL test ok.
- `npx tsc --noEmit`: clean. `npx eslint tests/m30 tests/unit src/lib/learn src/domain/twin src/domain/growth`: clean.
- Attempted and failed, not a product finding: `next build` in this worktree stops with "Symlink [project]/node_modules is invalid, it points out of the filesystem root" (Turbopack and the shared symlinked `node_modules`). It needs to be run in the main checkout. No browser spec was run.

## 4. What the orchestrator should do (nothing here is applied)

1. **Run `next build` and the browser specs in the main checkout** (`tests/career-app.spec.ts`, `twin-home.spec.ts`, `graph-pages.spec.ts`, `learn-reader.spec.ts`, `provenance-pages.spec.ts`, `discovery-qa.spec.ts`, control-room specs). `docs/integration/discovery2.md` reported a blocking build failure on `/api/cron/indexnow`; its tracing key is in `next.config.ts` now but the build is the proof.
2. **Set `GROWTH_OPERATOR_TOKEN`** (32 or more random characters) in the deployment environment and add an empty `GROWTH_OPERATOR_TOKEN=` line to `.env.example`. Until then the whole `/api/growth/*` API answers 404 and sensing cannot be driven.
3. **Environment for sending:** `BREVO_API_KEY` or `RESEND_API_KEY` (edition email) and `TELEGRAM_BOT_TOKEN` plus `TELEGRAM_CHAT_ID` (Telegram). Without them the jobs export rather than send, which is the designed fallback.
4. **Two optional links still point at old places:** `src/domain/launch/nba.ts` `set_goal` links to `/app/learn` (no role chooser; the Twin routes it to `/app/career`), and `practice-interview` in `src/lib/intel/gaps.ts` links to `/app/tools/interview` (scholarship coaching) instead of `/app/launch/interviews`. Also, the public course overview (`src/app/(web)/learn/[slug]/page.tsx`) does not link its Project section to `/app/proof/courses/<slug>/project` (`docs/integration/bridge.md` section 3).
5. **Run a staging pass** with hosted Supabase Auth, a real AI key and a real sender to close the gaps M30 could not (list in `docs/ACCEPTANCE_M30.md`).

## 5. Observations for other workstreams (no change made)

- **Career and Learn can disagree.** The Career next-best-action can recommend a prerequisite course that is outside the learner's mapped path. The journey follows the NBA (step 10) and records the choice. Learn or Career should decide which is authoritative or say why they differ in the UI.
- **`learn_verify_completion` trusts its project flag** (service role only). The service computes it from accepted artifacts, but the SQL function will believe a caller that passes `true`. If it should instead read `learn_accepted_projects` itself, that is a migration in the Learn range.
- **No real catalogue record carries a `career` block**, so Career launch has no real opportunity to match. Authoring one (in `content/`, not M30's to edit) would let step 25 stop using a synthetic clone.
- **Docs that are stale:** `docs/DISCOVERY.md` and its integration notes still say some providers are not live; the types are live by default (`DEFAULT_LIVE` in `src/lib/discovery/flags.ts`) and the M30 discovery spec asserts the pages exist in `BUILT_PAGE_ROUTES`.
