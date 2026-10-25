# Integration notes: Career launch (M16 + M29)

For the orchestrator. Shared files this workstream does not own.

## 1. Additive edits already made inside allowed shared files

| File | Edit |
| --- | --- |
| `src/lib/opportunity-domain.mjs`, `.d.mts` | kinds `apprenticeship`, `job`; alias `research_placement`; title regex for apprenticeship |
| `src/data/types.ts` | `OpportunityType` adds apprenticeship, traineeship, accelerator, job; domain `kind` adds apprenticeship, job; `Opportunity.career?: unknown` |
| `src/lib/intel/types.ts` | `CareerEligibilityDimension`; `EligibilityRule.dimension` accepts it |
| `src/lib/intel/eligibility.ts` | `decideEligibility(o, rules, today, {decisiveMismatch})` extracted from `assessEligibility`; behaviour for M7 callers unchanged |
| `src/lib/intel/goals.ts`, `match.ts` | goal options and labels for apprenticeship, accelerator, job |

## 2. scripts/build-opportunities.mjs (required for career data to reach the catalogue)

1. `TYPES`: add `"apprenticeship", "traineeship", "accelerator", "job"`.
2. Allow empty levels for career records: replace `if (!levels.length) { bad("no valid levels"); continue; }` with `if (!levels.length && !r.career) { bad("no valid levels"); continue; }`.
3. Do not default unknown nationality eligibility to "any" for career records: change `eligibility: { countries: r.eligibleCountries === "any" ? "any" : r.eligibleCountries ?? "any", ...` to `r.eligibleCountries === "any" ? "any" : r.eligibleCountries ?? (r.career ? [] : "any")`. (`[]` is read by M7 as "not stated".)
4. Pass the block through: add `...(r.career && typeof r.career === "object" ? { career: r.career } : {}),` to the pushed record. It is validated on read by `parseCareerBlock`.
5. Records with an unknown closing date already use `deadlineUnconfirmed`; ingested records always have a date.

## 3. next.config.ts

Add `content/interviews/**` and the course files to the routes that load them:
`"/app/launch/**": ["./content/interviews/*.json", ...courseFiles]` and `"/api/launch/**": ["./content/interviews/*.json"]`. The Launch page also reads `content/courses` (for `courseOffers`), so include `courseFiles` for `/app/launch/**`.

## 4. Navigation

Add "Career launch" (`/app/launch`) to the app shell. Applications of interviews link to `/app/launch/interviews?opp=<slug>`; the existing `practice-interview` action in `src/lib/intel/gaps.ts` still points at `/app/tools/interview` (scholarship coaching); switch it to `/app/launch/interviews` if you want one entry point.

## 5. Cron

Add a job `career-ingest` to `src/app/api/cron/[job]/route.ts` calling `runCareerIngest()` from `src/lib/launch/ingest/runtime.ts`, and schedule it with pg_cron like the other jobs (daily is enough). With no configured source it returns `{sources:0, note:"no career source is configured"}`. Optional: extend `recheckBatch` to include live cycles without a deadline so deadline-less listings are rechecked.

## 6. Migrations 0060-0064

| File | Purpose |
| --- | --- |
| 0060_launch_career_opportunities.sql | widens programme kinds, re-declares `private.opportunity_domain_kind`, `opportunity_career_requirements` (server-only, Known shape enforced), non-blocking sync trigger from `collected_opportunities` |
| 0061_launch_profiles.sql | learner-stated facts and preferences, own-row RLS |
| 0062_launch_interview_sessions.sql | sessions and answers, composite foreign keys, plan and status guards |
| 0063_launch_interview_evaluations.sql | deterministic and advisory AI rows; AI rows cannot carry a score |
| 0064_launch_interview_progress.sql | `security_invoker` view of deterministic points |

All have rollback comments; replay verified with `scripts/rehearse-migrations.sh`.

## 7. Environment

`GROQ_API_KEY` (already used) enables optional AI interview suggestions; without it they are unavailable. No new variables.

## 8. Other

Record `career` blocks in `content/opportunities/*.json` (editors) to give qualification something to compare; the unit test `launch-catalogue.spec.ts` validates every block against the registry. The Passport is unchanged: interview practice never feeds it.
