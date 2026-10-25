# Execution contract for parallel workstreams (M11–M30)

Every workstream agent reads this first. It exists so many agents can build at once without colliding and without drifting from the product rules.

## Product rules (from the mandate, non-negotiable)
- No placeholders: no "coming soon", TODO pages, lorem ipsum, fake data presented as real, buttons that do nothing, routes without domain logic.
- Unknown stays unknown. Keep eligibility, readiness, fit, skill evidence, course completion, mastery and provider verification as separate concepts.
- AI is subordinate: it may explain, teach and recommend from canonical state. It never decides payment entitlement, course completion, assessment results, evidence validity, certificates, eligibility, verified opportunity facts or application state. Those are deterministic server logic.
- Plus status never affects truth, ranking, eligibility, verification or scam analysis.
- Preserve M1–M10. Do not weaken auth, RLS, tests or payment security. Do not touch `src/lib/paystack.ts`, `src/lib/payments.ts`, `src/app/api/pay/**`, or billing migrations.
- No production operating workflow may depend on GitHub Actions. Schedules are Supabase `pg_cron` calling `/api/cron/<job>` (see docs/OPPORTUNITY_ENGINE.md).
- Public pages must be crawlable semantic HTML (server-rendered), truthful JSON-LD only, mobile-first, keyboard accessible, no giant client bundles.
- Never print or commit secrets. Never fabricate sources, statistics, ratings, outcomes, accreditation or provider relationships.

## This is NOT the Next.js you know
`AGENTS.md` applies: before writing any route, layout, metadata, caching or route-handler code, read the relevant guide under `node_modules/next/dist/docs/` and heed deprecations.

## Shared foundation already in the repo (reuse, do not duplicate)
- Evidence levels and rules: `src/domain/career/{types,evidence,graph,registry}.ts`. Skill ids are `<school>.<slug>` with school in `ai | sw | lead | career`.
- Learner evidence ledger (single source of learner skill state): migration `0045`, server API `src/lib/career/evidence-server.ts` (`recordEvidence`, `loadEvidence`). Nothing else may create evidence rows or keep a parallel skills table.
- Course content model + audit: `src/domain/learn/course.ts`; courses are `content/courses/<slug>.json`; matrix `content/courses/_matrix/matrix.json`; per-school plans `content/courses/_matrix/plan-<school>.json`; audit `npm run audit:courses` (`COURSE_SLUG=<slug>` to audit one course).
- Opportunity model: Provider -> Programme -> Cycle (M2), evidence (M3), search (M5), eligibility (M7), Passport (M8), Application OS (M9), lifecycle (M10). Extend these; do not create parallel opportunity tables.
- Server DB access: `adminDb()` in `src/lib/collector/db.ts` (service role, server only). Cron jobs: `src/app/api/cron/[job]/route.ts`.

## File ownership (collisions are the main risk)
Write ONLY inside your owned paths. If you need a change in a shared file (package.json, tsconfig, nav/layout, sitemap index, robots, another agent's files), do NOT edit it: write the exact change into `docs/integration/<your-workstream>.md` and the orchestrator will apply it.

## Migrations
Use only your assigned number range, file name `NNNN_<topic>.sql`, additive, with a rollback comment, RLS enabled on every new table, no client write access to authoritative tables, indexes on foreign keys. Prove them on a fresh database:
`REHEARSAL_DB=<your_unique_db_name> PGHOST=/tmp PGPORT=5544 PGUSER=postgres scripts/rehearse-migrations.sh`
(a local Postgres is running; the script replays all migrations and runs `tests/sql/*.sql`). Add your own SQL tests as `tests/sql/<topic>.sql` (see existing ones for the style).

Ranges: sources 0040-0044 | career 0046-0049 | learn 0050-0054 | mastery 0055-0059 | launch 0060-0064 | growth core 0065-0069 | authority/today/distribution 0070-0074 | partners/ambassadors/widgets 0075-0079 | experiments 0080-0084 | discovery 0085-0089 | spare 0090-0099.

## Working in your worktree
You run in an isolated git worktree. First: `ln -s /home/user/Providia-/node_modules node_modules` (do not run npm install). Verify with:
- `npx tsc --noEmit` (must be clean for your files)
- `npx eslint <your paths>`
- `npx playwright test --project=unit tests/unit/<your specs>` (set `NEXT_PUBLIC_DEMO_MODE=1`)
- migrations via the rehearsal script above.
Commit your work to your branch with clear messages (end each message with the two attribution lines: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01V16EssYSema9JcnbVTitKs`). Do not push. Do not merge. Do not run the full Playwright e2e suite or `next build` unless your workstream says so (they are slow and the orchestrator runs them at integration).

## Quality bar
Real domain logic with tests for the invariants (including adversarial/security cases for anything that touches evidence, completion, certificates, uploads, fetching, embeds or public APIs). Say plainly in your report what is NOT done. Do not claim PASS for anything you did not verify by running it.

## Report format (your final message)
Return: files created/changed; migrations; tests added and their pass counts (actual numbers); what is verified by running vs. only written; integration changes the orchestrator must apply (also in docs/integration/); known gaps. Be factual.
