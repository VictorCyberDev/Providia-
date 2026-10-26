# Integration changes for the bridge workstream that the orchestrator must apply

The bridge owns only its own paths. These changes are in shared files. See `docs/BRIDGE.md` for what was built.

## 1. Register the evidence-changed listener (src/instrumentation.ts)

One line, once, in `register()` for the Node.js runtime. Mastery and Learn both call it after evidence is written. Idempotent, so repeated or hot-reloaded calls do not double-fire.

```ts
// inside register(), nodejs runtime only
const { registerEvidenceHooks } = await import("@/lib/bridge/register");
registerEvidenceHooks({ onEvidenceChanged: (userId, skills) => recomputeReadiness(userId, skills) });
```

`recomputeReadiness` is whatever the career workstream exposes. The listener may be async; its failures are swallowed because the evidence is already stored. Pass `onMasteryEvidenceChanged` and `onLearnEvidenceChanged` separately instead if the two need different handling.

## 2. Ship the course files with the routes that now read them (next.config.ts)

Mastery now resolves course tasks from `content/courses/*.json` (it already needed `content/simulations/**`, see `docs/integration/mastery.md`). Add `"./content/courses/*.json"` to `outputFileTracingIncludes` for:

- `/app/proof/courses/[slug]/[task]`
- `/api/mastery/submissions`, `/api/mastery/submissions/[id]`, `/api/mastery/submissions/[id]/review-request`
- `/api/mastery/review`, `/api/mastery/review/[id]`, `/api/mastery/proof`
- `/api/learn/lecturer` (state reads the current course version; already listed by Learn)
- `/app/learn/[slug]/assessment` and `/learn/[slug]/[lessonId]` (already listed by Learn)

Without it a deployed bundle finds no course file: course tasks 404 and the lecturer's lesson progress is unknown.

## 3. Links (shared navigation and Learn's course overview)

- The certificate page already links to `/app/proof/courses/<slug>/project` when a project is required and not accepted.
- Learn's public course overview (`src/app/(web)/learn/[slug]/page.tsx`, not owned by the bridge) should link its "Project" section to `/app/proof/courses/<slug>/project` for signed-in learners, and to `/app/proof/courses/<slug>/simulation` when `course.simulation` exists.
- `/app/proof` and `/app/proof/review` navigation: see `docs/integration/mastery.md` section 2.

## 4. Migrations

`0054_learn_accepted_projects_seam.sql` and `0059_mastery_course_tasks.sql`, in numeric order with the rest. 0054 defines an empty stand-in for the view and 0059 replaces it, because the mastery tables only exist from 0055. Apply 0059 with a role that owns `mastery_submissions` (the normal migration path).

## 5. Environment

Nothing new. Course projects use the same `GROQ_API_KEY` (optional: without it submissions go to the reviewer queue) and `ADMIN_EMAILS` (reviewers) as the rest of Mastery. Nobody reviewing means nothing is accepted.

## 6. Notes for other workstreams

- `src/lib/mastery/testing.ts` and `tests/fixtures/courses/fake-store.ts` are reused by the bridge tests unchanged.
- The lecturer's state port is now `learnState(reads, evidence, versionOf)` in `src/lib/lecturer/state.ts`; `defaultState` is `learnState(supabaseLearnReads())`.
- `onMasteryEvidenceChanged` (`src/lib/mastery/runtime.ts`) keeps its signature; its listeners now live on `globalThis` (`src/lib/bridge/hooks.ts`).
