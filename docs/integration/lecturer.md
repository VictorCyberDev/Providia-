# Integration: AI Lecturer

The orchestrator wires these; the lecturer workstream owns none of the files below.

## 1. Mount the panel on the lesson page (learn workstream's page)
```tsx
import { LecturerPanel } from "@/components/learn/LecturerPanel";

<LecturerPanel
  courseSlug={course.slug}
  lessonId={lesson.id}
  goalRoleId={learnerGoalRoleId /* from career goal, optional */}
  checkpointAttempts={answeredCheckpoints /* [{index, selected}] from the page's own state, optional */}
  offlineHelp={{ recap: lesson.recap, misconception: lesson.misconception, workedExample: lesson.workedExample }}
/>
```
On an assessment attempt page render `<LecturerPanel ... surface="assessment" />` (it shows the integrity notice and sends nothing) or do not render it.

The panel gets its token from `supabase().auth.getSession()` like `src/lib/aiAssist.ts`.

## 2. Wire the live-attempt signal (important for integrity)
`src/lib/lecturer/state.ts` exports `defaultState: StatePort`. Its `attemptStatus` returns `{live:false, known:false}` because no attempt table exists yet in this branch. Once the learn workstream's attempt table exists, implement `attemptStatus(userId, courseSlug)` to return `{live:true, known:true}` while a graded attempt is open, and implement `completedLessonIds` and `attemptSummary` (per-skill `{skill, correct, total}`, no item ids or text). This file is lecturer-owned; the learn workstream should hand the orchestrator the query, or the orchestrator edits `defaultState`. Until then the guard still blocks the assessment surface and assessment-answer requests, and the model never holds assessment items, but a learner who opens the lecturer from a lesson tab during a live attempt is not blocked.

## 3. next.config
`getCourse` (`src/lib/learn/catalog.ts`) needs `outputFileTracingIncludes` for `content/**`; already required by the learn workstream.

## 4. Optional: session transcript and telemetry
The lecturer stores nothing but the `ai_usage` counter (existing migration 0003) and a content-free `console.info` line per turn. A transcript table was not created (no migration range assigned). If product wants transcripts, add a table in the learn range with RLS (owner select only, no client write) and add a write-only call in `route.ts` after `runLecturer`; `runLecturer` takes an optional `log` hook for this.

## 5. Plan limits
Constants `FREE_DAILY = 15` and `PLUS_DAILY = 60` in `src/lib/lecturer/quota.ts`. Free goes through `ai_take` (database clamp: 20 a day shared with other AI features). Plus is counted by the service role on `ai_usage` with an optimistic update. If a dedicated `ai_take_lecturer` RPC is wanted, add it in a migration and swap `supabaseQuota`.

No package.json, nav, sitemap or migration changes are required.
