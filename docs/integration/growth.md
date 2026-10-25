# Growth Runtime: integration changes for the orchestrator

Everything below is outside the paths owned by the growth workstream. Nothing in it has been applied.

## 1. Environment

| Variable | Where | Value |
| --- | --- | --- |
| `GROWTH_OPERATOR_TOKEN` | Vercel project env (server only) and the external scheduler's secret store | at least 32 random characters, e.g. `openssl rand -base64 48`. Unset or shorter than 32 means the whole `/api/growth/*` API answers 404. |
| `CRON_SECRET`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL` | already exist | reused by `/api/cron/growth/*` |

Add `GROWTH_OPERATOR_TOKEN=` (empty) to `.env.example` if the repo keeps one.

## 2. pg_cron schedule (sensing only)

The existing `private.call_collector(p_job)` posts to `https://providia.app/api/cron/<p_job>` with the vault CRON_SECRET, so the new
routes need only these schedules (apply as a new migration in the orchestrator's range, not in `0065-0069`):

```sql
select cron.schedule('growth-sense', '40 3 * * *', $$select private.call_collector('growth/sense')$$);
select cron.schedule('growth-score', '55 3 * * *', $$select private.call_collector('growth/score')$$);
select cron.schedule('growth-purge', '15 5 * * *', $$select private.call_collector('growth/purge')$$);
```

`sense` ingests the previous UTC day and checks off the `sense` step of run `daily.<date>`. Re-run a day with `?date=YYYY-MM-DD`.

## 3. Producer change for zero-result search (the one thing sensing needs and the repo does not capture)

Today `ExploreView` calls `track("search")` with no query or result count and `analytics_events` has no column for either, so
search demand and zero-result demand cannot be sensed. The sink is ready (`growth_search_terms`, `growth_record_search_term`).
Needed producer change, in files this workstream does not own:

1. `src/lib/analytics.ts`: add an optional `q` (the submitted term, max 80 chars) and `rc` (result count, integer) to the
   `search` event, e.g. `export const trackSearch = (term: string, results: number) => send("event", { n: "search", q: term.slice(0, 80), rc: results });`
2. `src/components/explore/ExploreView.tsx` `commitSearch`: replace `track("search")` with `trackSearch(term, results.length)`
   (results is computed in the same component; count listings only, not warnings-only filters).
3. `src/app/api/t/route.ts`, after the existing insert and only when `name === "search"`:

```ts
const q = clip(b.q, 80);
const rc = Number.isFinite(Number(b.rc)) ? Number(b.rc) : null;
if (q && rc !== null) {
  await adminDb().rpc("growth_record_search_term", { p_term: q, p_zero: rc === 0, p_visitor: visitor, p_country: country });
}
```

`growth_record_search_term` rejects (returns false, stores nothing) terms that contain `@`, `/`, `\`, or six or more consecutive
digits, are shorter than 2 or longer than 80 characters, or arrive without a visitor hash. The visitor is the existing daily rotating
hash; nothing new is collected about a person, and the sensing aggregate suppresses any term with fewer than 5 distinct visitors.
Update the privacy page's analytics paragraph to say the search terms people submit (not tied to an account) are counted in
aggregate. `purgeOldAnalytics` window (395 days) is mirrored by the `growth/purge` cron job.

## 4. Optional producers (no growth code change needed once they exist)

* Eligibility and readiness checks: emit `track("eligibility_check")` and `track("readiness_check")` from the M7/M13 surfaces. They
  appear automatically as `event_count` signals.
* Referral attribution: where the referral link is generated and claimed (`claim_referral` / signup trigger), set
  `referrals.source_channel` (`^[a-z0-9_]{1,40}$`) and `referrals.campaign` (`^[a-z0-9_-]{1,60}$`) from a `?ch=` / `?c=` query on
  `/join/<code>`. The columns exist (migration 0067); `growth_sense_referrals` aggregates them and shows `unknown` until they are set.
* Provider-change signals: when the M3 change feed is ready, add a `growth_sense_*` function that reads it (read-only, k not
  applicable because it is not user-derived), flip `external.provider_changes` to `connected` and give the adapter a `fetchSignals`.
  Until then SQL refuses signals from that source.
* Learning and career tables from other workstreams: add one `growth_sense_<name>` read-only aggregate (with `having count(distinct
  user_id) >= growth_k_min()`) per table and a mapper in `src/lib/growth/sensing.ts`. `growth_sense_available()` already feature-detects.

## 5. Suggested external operator loop (ChatGPT Scheduled Task or any scheduler)

Give the task only `GROWTH_OPERATOR_TOKEN` and the base URL. Every write needs an `Idempotency-Key`; derive it from the work item
(e.g. `decision:<run_key>:<demand_object_id>`), so a retry replays instead of duplicating.

1. `GET /api/growth/resume`. If `run` is null, `POST /api/growth/start_run` with `run_key = daily.<UTC date>` and the standard plan.
   Otherwise continue at `nextStep` using the stored `cursor`.
2. `sense` is normally done by pg_cron; if `nextStep` is `sense` and it is missing, call `/api/cron/growth/sense` through the scheduler.
3. `score`: `POST /api/growth/score_demand_object` for each of `GET /api/growth/list_demand_objects`.
4. `decide`: `GET /api/growth/demand_report` (pass `assets` as `{slug, path, updatedOn}` of existing content), pick items, then
   `POST record_decision` citing the `observation_ids` / `signal_ids` behind it.
5. `create`: `create_content_asset`, `create_content_version` (with `sources`), `approve_content_version` (after human or
   editorial review), `record_internal_link`.
6. `distribute`: `enqueue_distribution_job`; the channel adapter (outside this repo) posts and reports `record_distribution_result`.
7. `learn`: `record_hypothesis` / `record_experiment` / `record_experiment_outcome`; `record_referral_event`.
8. After every step: `POST checkpoint_run` with `step` and `cursor`.

## 6. Nothing else to change

* No edit to `src/app/api/cron/[job]/route.ts` (the new route is `src/app/api/cron/growth/[job]/route.ts`; the static `growth` segment
  wins over the dynamic `[job]`).
* `package.json`, nav, sitemap, robots, layout: untouched. `zod` is already a dependency.
* Apply migrations `0065-0069` in order. `0065` creates role `growth_owner`; on Supabase the migrating role needs permission to
  `GRANT growth_owner TO <migrator>` (done inside the migration; if it is refused the later `ALTER FUNCTION ... OWNER` fails loudly
  rather than leaving definer functions owned by a privileged role).
