# Opportunity engine: runtime and verification

## Runtime independence (A1)

Verified from the repository and the live database on 2026-10-24: nothing that discovers, checks or expires opportunities needs GitHub Actions.

| Step | Where it runs |
| --- | --- |
| Schedule | Supabase `pg_cron` jobs `collector-discover` (6 h), `collector-process` (10 min), `collector-daily` (04:30), plus `collector-recheck` (15 min, migration `0037`) |
| Trigger | `private.call_collector(job)` posts to `https://providia.app/api/cron/<job>` with the `CRON_SECRET` bearer token from Vault |
| Worker | `src/app/api/cron/[job]/route.ts` on Vercel, each job bounded by `maxDuration` and a time budget |
| State | Supabase tables (`collected_posts`, `collected_opportunities`, `opportunity_*`) |

GitHub holds source, migrations and tests only. CI is a mirror, not a dependency. Release validation without hosted CI is `npm run typecheck && npm run lint && npm run test:unit && npm run build`, then Playwright against `npm run start`, plus `scripts/rehearse-migrations.sh`.

Known remaining dependency that is not Actions but is still a build dependency: the public catalogue is generated at build time (`prebuild`), and the daily job triggers a Vercel rebuild through `DEPLOY_HOOK_URL` when listings change. Fresh listings therefore appear after a rebuild, not on write. Replacing that with database-backed reads (A2) is the next structural step and is not done.

## Real re-verification (A4, first slice)

`src/lib/collector/observe.ts`, job `recheck`:

1. Pick the most urgent live listings (deadline within 30 days first, then never-checked, then oldest check).
2. Fetch each official page.
3. Record the fetch as an immutable M3 source snapshot through `public.m3_observe_source` (migration `0037`). Source health moves to `unavailable` only after three consecutive failed observations, so one network error cannot invalidate verified evidence.
4. Advance a listing's `lastVerified` only if the page was readable **and** still states the recorded deadline. A page that no longer shows the deadline is recorded as an observation and left for review; nothing is edited.

Not done yet, and stated plainly: this writes sources and snapshots, not fact evidence. Fact evidence, change events (`m3_record_change`) and strict verification still need extraction of each fact from a snapshot, plus wrapper functions because `private.*` is not reachable from the API. Existing cycles are not backfilled with evidence: no snapshot exists for the original collection, and inventing one would be fabricated provenance.

## Rehearsal

`scripts/rehearse-migrations.sh` replays every migration on a scratch local Postgres with stubs for the Supabase-managed parts, then runs `tests/sql/*.sql`. It showed that a fresh database could not be built (`0000` assumed legacy tables that only exist in production); `0000` now uses `alter table if exists`, which is a no-op difference on production where those tables exist and the migration is already recorded.
