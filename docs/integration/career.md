# Integration notes: M13 Career Intelligence + M14.7 feedback loop

Changes the orchestrator must apply in files this workstream does not own. Everything else is already in place.

## 1. Feedback loop wiring (needed for history to update after learning and proof)

The loop is `recomputeCareerSafely(userId)` in `src/lib/career/recompute.ts`. Wire it in two places.

**Learn** (`src/lib/learn/runtime.ts`): wrap the recorder so a recompute follows any evidence Learn actually wrote.

```ts
import { withCareerRecompute } from "@/lib/career/recompute";
// ...
return { store: supabaseStore(), evidence: withCareerRecompute(ledgerRecorder), projectAccepted: isProjectAccepted, newSeed: ... };
```

**Mastery**: two options.

- Direct (recommended, independent of how Next bundles instrumentation): in `src/lib/mastery/runtime.ts`, inside `masteryDeps().onEvidenceChanged`, after the listener loop add `await recomputeCareerSafely(userId);` (import from `@/lib/career/recompute`). It never throws.
- Registration (what the mandate describes): call `registerCareerFeedbackLoop()` from `@/lib/career/register` once at server start, for example in `src/instrumentation.ts`:

  ```ts
  export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
      const { registerCareerFeedbackLoop } = await import("@/lib/career/register");
      registerCareerFeedbackLoop();
    }
  }
  ```

  Caveat: this relies on the instrumentation module and the Mastery route handlers sharing one instance of `src/lib/mastery/runtime.ts`. If they are bundled separately the listener will not be seen, which is why the direct option is recommended. Use one or the other, not both (both is harmless, because identical states are never stored twice, but it doubles the reads).

Without this wiring nothing is lost: `/app/career`, `/api/career/overview` and `/api/career/changes` persist the live state each time they are read, and every goal change and declared skill recomputes immediately. Wiring only makes "what changed" current between visits.

## 2. `next.config.ts`: trace simulation files into the career routes

The career routes already get `courseFiles` (courses and paths). They also read Mastery tasks to recommend projects, simulations and assessments, so add the simulation files:

```ts
"/app/career/**": [...courseFiles, ...simulationFiles],
"/api/career/**": [...courseFiles, ...simulationFiles],
```

Important for the feedback loop: the recompute runs inside Learn and Mastery routes. The snapshot includes the next best action, which depends on the course catalogue, so every route that triggers a recompute must be able to read `content/courses/*.json`. `/api/learn/**` and `/api/mastery/**` already include `courseFiles`. If a trigger route is added later without them, recompute would see no courses and store a snapshot whose next action is "no course", which then flips back on the next read.

## 3. Navigation

`src/components/shell/nav.ts` (the tab bar has five slots). Add a Career entry or fold it under an existing tab, for example:

```ts
{ href: "/app/career", label: "Career", icon: Route, match: (p) => p.startsWith("/app/career") },
```

(`Route` from `lucide-react`.) If the five slots are kept, link `/app/career` from the Me page and the Quick panel, and from Home when the learner has no goal. The pages exist and are functional; no stub routes.

## 4. Migrations (0046 and 0047; 0048 and 0049 unused)

| File | Purpose |
|---|---|
| `0046_career_snapshots.sql` | Append-only `career_snapshots` (own-read RLS), `record_career_snapshot` (service role, dedupes identical state, refuses another user's goal). |
| `0047_career_goal_functions.sql` | `save_career_goal`, `set_primary_career_goal`, `archive_career_goal` (SECURITY INVOKER, so RLS applies), an archived-not-primary check (NOT VALID, so it cannot fail on existing rows), an `updated_at` touch trigger, and explicit authenticated grants on `career_goals`. |

Both are additive with rollback notes at the top. Proven on a fresh database with `scripts/rehearse-migrations.sh`.

## 5. For other workstreams

- Career Twin and others: `import { summarizeCareerState } from "@/lib/career/state"`. Returns goal, label, coverage, top gaps, next best action, the last delta and last snapshot time. Pass an id that came from an authenticated session or a trusted server event.
- Launch workstream: deepen `relatedOpportunities` in `src/lib/career/opportunity-link.ts` behind the same signature and result shape. Change `basis` only if the matching really changes.
- Learn and Mastery do not need to change how they record evidence.

## 6. Environment

No new environment variables. Accounts are required for personal views: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY` (the evidence ledger is read with the server key, scoped to the authenticated user id). Without them the pages and API say the personal views are unavailable and role browsing still works.

## 7. Cron

None. Nothing in this workstream is scheduled.
