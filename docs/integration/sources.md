# Integration notes: sources workstream (M12 + M27)

For the orchestrator. Nothing here edits a shared file; apply what you want.

## No shared-file edits are required for correctness

- Migrations `0040` to `0044` replay cleanly after `0037` and before `0045` (rehearsal passes).
- The cron schedule `collector-recheck` (migration 0037) is unchanged. `src/app/api/cron/[job]/route.ts` still calls `recheckBatch`; only its doc comment changed. The `recheck` job result now also carries `skipped`, `materialChanges`, `unavailable`, `expired` and per-outcome `healthState`.
- `src/lib/collector/web.ts` `fetchPage` keeps its signature and return shape; it now goes through the SSRF-safe fetcher (https or plain http on public hosts, default ports, first 1.5 MB kept).

## Suggested follow-ups (shared files, not applied)

1. Admin or editorial surface: call `loadCycleProvenance(cycleId)` (`src/lib/sources/provenance-server.ts`) and render `facts[]` (state, sources, last checked, changed, source health, open flags, explanation). Server-only (service role). A public "where does this come from" panel should use only fields already public (source URL, last checked, state), never contacts or flags' internal reasons.
2. Editorial actions that need API routes: `source_clear_fact_flag`, `source_set_domain_verification`, `source_review_correction`, `source_set_ownership`. All are service-role functions and require an actor reference and a note or basis.
3. A health dashboard can read `public.source_change_log` and `public.source_health` (service role).
4. `docs/OPPORTUNITY_ENGINE.md` section "Real re-verification" can point to `docs/SOURCE_NETWORK.md`; its "Not done yet" paragraph about change events is now partly done (change events and flags are written; fact evidence and strict verification remain editorial).
5. Optional: a second pg_cron schedule is not needed. If recheck volume grows, raise `recheckBatch(max)` in the cron route (currently 8 per 15 minutes).

## Environment

No new environment variables. No new dependencies (`node:dns`, `node:http`, `node:https` only).
