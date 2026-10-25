# Integration notes: M15 mastery + proof

Changes the orchestrator must apply (shared files this workstream does not own).

## 1. next.config.ts: ship the authored content

Add `content/simulations/**` to `outputFileTracingIncludes` for the routes that load it (same pattern as `content/courses/**`): `/app/proof`, `/app/proof/simulations/[id]`, `/app/proof/projects/[id]`, `/app/proof/assessments/[id]`, and the `/api/mastery/**` routes (`/api/mastery/submissions`, `/api/mastery/assessments/[id]/attempt`, `/api/mastery/simulations/[id]/run`, `/api/mastery/proof`, `/api/mastery/review`, `/api/mastery/review/[id]`, `/api/mastery/submissions/[id]`, `/api/mastery/submissions/[id]/review-request`). Without it the loaders (`src/lib/mastery/content.ts`, which read `process.cwd()/content/simulations`) find no files in the deployed bundle and every task 404s.

## 2. Navigation

Add a link to `/app/proof` ("Proof") in the app shell navigation. Add `/app/proof/review` to the admin navigation. The pages exist and are functional; no stub routes.

## 3. Passport integration (read model, no second store)

`GET /api/mastery/proof` returns `passportItems`: accepted artifacts shaped like `PassportEvidenceItem` (`src/lib/mastery/passport.ts`, source `"mastery"`, always `status: "known"`). The Application Passport view (`src/components/passport/ApplicationPassportView.tsx`, not owned here) should fetch it with `authHeader()` and list the items under a "Proof of skill" section, linking to `href`. Widen `PassportEvidenceItem["source"]` in `src/lib/intel/passport.ts` to include `"mastery"` if the items are merged into that type. The items come from the SQL view `mastery_accepted_artifacts` over immutable submission and decision rows; nothing is copied.

## 4. Readiness recomputation hook

Mastery never computes readiness. After evidence is written it calls listeners registered with `onMasteryEvidenceChanged((userId, skills) => ...)` from `src/lib/mastery/runtime.ts`. The career workstream or the orchestrator registers its recompute there once at server start (for example in `src/instrumentation.ts`). Listener failures are swallowed because the evidence is already stored; readiness is recomputed on next read anyway.

## 5. Course assessments (Learn)

Learn may adopt the pure scorer: `import { scoreAssessment, publicAssessment } from "@/domain/mastery/scorer"`. Learn should keep its own attempt storage, or reuse `mastery_assessment_attempts` through `attemptAssessment` in `src/lib/mastery/service.ts`. Both write `assessment_passed` with authority `system` through `recordEvidence`.

## 6. Environment

`GROQ_API_KEY` (already used by `/api/ai`) enables the AI proposal. Without it, work that would need a proposal goes to the reviewer queue; nothing is accepted automatically. `ADMIN_EMAILS` defines reviewers.

## 7. Migrations (0055-0058; 0059 unused)

| File | Purpose |
|---|---|
| 0055_mastery_assessment_attempts.sql | server-scored attempts, shared append-only trigger function |
| 0056_mastery_submissions_evaluations.sql | submissions, append-only evaluations, integrity guard trigger, `mastery_create_submission` |
| 0057_mastery_simulation_runs_storage.sql | simulation runs, private `mastery-artifacts` bucket and owner read policy |
| 0058_mastery_proof_views.sql | `mastery_latest_decision`, `mastery_accepted_artifacts` (Passport read model), `mastery_review_queue` |

Production note: the migrations insert into `storage.buckets`; apply them with a role that can write that table (the normal Supabase migration path).

## 8. Skill ids referenced by authored content that may not exist in the career framework

At the time of writing `src/domain/career/verticals/ai.ts` had no skills (version 0.0.0, pending authoring). Content references these ids. The orchestrator must reconcile them with the framework, either by adding these skills or by renaming the `skills` arrays in the listed files:

| Skill id | Used by |
|---|---|
| `ai.process-automation` | simulation `ai-invoice-process-automation` |
| `ai.workflow-design` | simulation `ai-support-triage-workflow` |
| `ai.llm-evaluation` | simulation `ai-llm-response-evaluation`, assessment `ai-llm-evaluation-check` |
| `ai.rag-pipelines` | simulation `ai-rag-pipeline-build`, project `ai-rag-evaluation-report`, assessment `ai-rag-pipelines-check` |
| `ai.agent-design` | simulation `ai-agent-workflow-design` |
| `ai.data-analysis` | simulation `ai-data-problem-investigation` |
| `ai.product-specification` | simulation `ai-feature-specification`, project `ai-feature-spec-project` |

`referencedSkills()` in `src/lib/mastery/content.ts` returns this list at runtime; a framework test can assert every id resolves.

## 9. Cron

No cron jobs are required. Nothing in this workstream is scheduled.
