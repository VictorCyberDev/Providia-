# Growth Runtime (M18) and sensing / demand intelligence (M19)

Growth is a system, not random posts. The daily loop is **measure, decide, create, distribute, learn, resume**, driven by an
**external scheduled operator** (ChatGPT Scheduled Tasks or any scheduler) against durable Supabase state. Nothing here runs on
GitHub Actions. The application only holds the state and exposes narrow, safe verbs.

## Moving parts

| Part | Where |
| --- | --- |
| Durable state (23 `growth_*` tables) | migrations `0065`-`0068` |
| Verb functions (`growth_api_*`, 27 of them) | migration `0069` |
| Operator HTTP API | `src/app/api/growth/[verb]/route.ts` -> `src/lib/growth/handler.ts` |
| Sensing jobs (pg_cron) | `src/app/api/cron/growth/[job]/route.ts` (`sense`, `score`, `purge`) |
| Domain logic (pure) | `src/domain/growth/` (normalise, score, k-anonymity, checkpoint, intelligence, schemas) |
| Sensing and adapters | `src/lib/growth/sensing.ts`, `external.ts` |

Naming: every table is prefixed `growth_` (`growth_signals`, `growth_decisions`, ...) so none clash with the opportunity engine.
The pre-existing `referrals` table is extended additively (`source_channel`, `campaign`), not replaced.

## Data model

* `growth_sources`: registry of signal sources with an honest `status` (`connected` / `adapter_defined` / `disabled`).
* `growth_runs`: `run_key` unique (one run per schedule slot), `plan` (ordered step names), `steps_done`, `cursor`, `status`.
* `growth_market_cells`: country / destination / field / audience cells.
* `growth_signals`: unique `(source, signal_key)`; `user_derived` rows must carry `distinct_users >= 5` (CHECK constraint).
* `growth_demand_objects`: normalised demand (intent, audience, geography, lifecycle stage, related entity), `dedupe_key` unique,
  `priority_score` + `score_breakdown`.
* `growth_demand_observations`: evidence for a demand object, linked to the signal that produced it; unique `(object, obs_key)`.
* `growth_decisions` + `growth_decision_evidence`: append-only (triggers and no UPDATE/DELETE grant). A decision cites the
  observation ids and signal ids that support it; only `hold` / `no_action` may omit evidence, and must say why.
* `growth_content_assets` / `growth_content_versions` / `growth_content_sources` / `growth_internal_links`.
* `growth_distribution_jobs` / `growth_distribution_results`.
* `growth_referral_events`, `growth_partners`, `growth_outreach`, `growth_hypotheses`, `growth_experiments`, `growth_experiment_outcomes`.
* `growth_idempotency` (verb, key, request hash, stored response) and `growth_audit_log` (append-only).
* `growth_search_terms`: the one new first-party sink (see below).

## Safety boundary

The growth interface has no authority over authentication, payments, subscriptions, eligibility, validated learner evidence,
certificates or verified opportunity truth. This is enforced in three independent layers.

1. **SQL role.** All `growth_api_*` functions are `SECURITY DEFINER`, pinned `search_path = public, pg_temp`, and owned by the
   dedicated nologin role `growth_owner`. `growth_owner` is granted SELECT/INSERT/UPDATE on `growth_*` tables only (no DELETE
   except on `growth_search_terms`; decisions, evidence and audit are SELECT/INSERT only). It has no privilege on `profiles`,
   `referrals`, `user_state`, `learner_evidence`, billing, opportunity or `auth` objects. Even a bug in a verb cannot mutate them.
   EXECUTE on every function is revoked from `public`, `anon`, `authenticated` and granted to `service_role` only. All growth
   tables have RLS enabled with no anon/authenticated policy.
2. **Code allowlist.** `src/lib/growth/db.ts` is the only database door of the growth code. `guardRpc` refuses any function not in
   `OPERATOR_RPC` (the operator token) or `CRON_ONLY_RPC` (cron secret, read-only sensing aggregates plus one purge). There is no
   table access, and no growth file imports payments, accounts, auth, billing or evidence modules (asserted by tests).
3. **Vocabulary.** The verb list (below) contains nothing that touches those domains.

`tests/sql/growth-core.sql` asserts the grants against the live catalog: `growth_owner` holds no privilege on any non-growth
relation in any schema, cannot use `auth`/`private`, cannot create objects, inherits no client role; every `growth_api_*` function
is definer-owned by `growth_owner` with a pinned search_path and is not executable by `anon`/`authenticated`; no function body names
a non-growth table; and, acting as `growth_owner`, reads of `profiles`, `referrals`, `learner_evidence`, `auth.users` and an UPDATE
of `profiles.plan` are refused by the database.

Content approval: a content version can be approved only when it cites at least one grounding source (`opportunity_cycle`,
`official_url` or `internal_page`). A growth signal shows demand, not that a claim is true, so it never grounds a claim. Content
here never stores or alters verified opportunity facts. Distribution jobs can be queued only for approved/published versions.
Experiments cannot record `supports`/`refutes` below the experiment's `min_sample`.

## Operator API

`POST|GET /api/growth/<verb>` with `Authorization: Bearer $GROWTH_OPERATOR_TOKEN`.

* The token must be at least 32 characters. It is compared in constant time (both sides SHA-256 hashed, then `timingSafeEqual`).
  Unset, short, missing or wrong all return **404** with no body detail, identical to an unknown verb.
* Every body is validated with zod (`.strict()`: unknown keys rejected). Validation errors return paths and messages only, never
  submitted values.
* Every write needs an `Idempotency-Key` header (8-128 chars) or `idempotency_key` body field. The same key with the same payload
  returns the stored response with `"replayed": true` and writes nothing; the same key with a different payload is a 409. Natural
  keys back this up (`run_key`, `(source, signal_key)`, `dedupe_key`, `(object, obs_key)`, `slug`, ...), so a retried scheduled run
  never duplicates even with new keys.
* Rate limit: 120 calls per minute, counted from `growth_audit_log` (so it holds across serverless instances). 429 + `Retry-After`.
* Body limit 256 KB.
* One `growth_audit_log` row per call (verb, idempotency key, outcome, HTTP status, SHA-256 of the canonical body). Request bodies
  and tokens are never stored or logged.
* Errors raised by SQL as `growth:<code>` map to 4xx (`not_found` 404, `idempotency_key_reused`/`slug_taken` 409, `missing_*` 400,
  business-rule codes 422). Anything else is a 500 with a generic body.

### Verbs

| Verb | Kind | Purpose |
| --- | --- | --- |
| `start_run` | write | create (or resume, by `run_key`) a run with an ordered `plan` |
| `checkpoint_run` | write | mark a `step` done, store a `cursor`, or set `paused`/`failed`/`abandoned`; completes the run when every step is done |
| `read_state` / `resume` | read | the given (or latest unfinished) run, its **`nextStep`**, remaining steps, source status, counts |
| `record_signal` | write | one signal; `user_derived` cells under 5 users come back `suppressed` and are not stored; unconnected sources are refused |
| `upsert_demand_object` | write | create or touch a normalised demand object (dedupes on `dedupe_key`) |
| `record_observation` | write | evidence for a demand object, linked to a signal |
| `score_demand_object` | write | compute and store the explainable score from stored observations |
| `record_decision` | write | append a decision with the observation / signal ids that support it |
| `explain_decision` | read | "why was this decision made" read model |
| `create_content_asset`, `create_content_version`, `approve_content_version`, `record_internal_link` | write | content |
| `enqueue_distribution_job`, `record_distribution_result` | write | distribution; `next_distribution_jobs` (read) lists due jobs |
| `upsert_partner`, `record_outreach` | write | partners and outreach |
| `record_hypothesis`, `record_experiment`, `record_experiment_outcome` | write | experiments |
| `record_referral_event` | write | identity-free referral funnel counts (needs 5 distinct referrers) |
| `list_signals`, `list_demand_objects`, `list_observations`, `demand_report` | read | state and G1 intelligence |

### Resumable runs

`start_run` with `{run_key: "daily.2026-03-09", kind: "daily", plan: ["read_state","sense","score","decide","create","distribute","learn"]}`.
After each step the operator calls `checkpoint_run` with the `step` and a `cursor`. If the task dies, the next invocation calls
`resume` and receives `nextStep` and the stored `cursor`. A run whose steps are all done becomes `completed` and `resume` moves on
to the next unfinished run (or returns `run: null`). Re-sending `start_run` for the same `run_key` returns the existing run.
The pg_cron `sense` job starts the same `daily.<date>` run and checks off the `sense` step, so the operator resumes at `score`.

A suggested operator loop for the scheduled task is in `docs/integration/growth.md`.

## M19 sensing

Internal signals come from existing first-party data with **no new personal data**. All sensing goes through read-only
`growth_sense_*` SQL functions (SECURITY DEFINER, `service_role` only, SELECT only: asserted by test) that return aggregates and
**suppress every cell with fewer than 5 distinct users/visitors** (`growth_k_min()`). `src/lib/growth/sensing.ts` suppresses again
(defence in depth and for derived sub-counts such as zero-result searchers), and the `growth_signals` CHECK constraint is the last
backstop. Nothing per-user (ids, emails) is ever returned or stored.

| Signal kind | Source | Notes |
| --- | --- | --- |
| `event_count` | `analytics_events` (`kind = event`) | per event name x country; visitors are daily hashes, so multi-day "visitors" are visitor-days |
| `page_views` | `analytics_events` (`kind = view`) | per normalised path x country |
| `referrer_visits` | `analytics_events` | referrer domain / UTM source / campaign |
| `saved_opportunity`, `application_opportunity`, `application_status`, `users_with_reminders` | `user_state` aggregates | saves, applications, reminders; snapshot as of the window end |
| `learning_activity` | `learner_evidence` | by school and evidence kind; **feature-detected** |
| `referral_funnel` | `referrals` | by day / channel / status |
| `search_volume`, `search_zero_result` | `growth_search_terms` | **empty until the producer change** in `docs/integration/growth.md` is applied |
| `sitemap_urls` | own public sitemap | external adapter, real and permitted, no secret |

Honest gaps:

* **Zero-result searches are not captured today.** The existing `track("search")` event carries no query and no result count, and
  `analytics_events` has no column for either. This workstream adds the privacy-light sink (`growth_search_terms` +
  `growth_record_search_term`: lowercase term, no emails/URLs/ids/long digit runs, result bucket, the daily visitor hash, country)
  and documents the producer change needed. Until it is applied, search signals are simply absent and `cannotFind` reports
  `insufficient_data` rather than "nothing is missing".
* **Page views, saves, follows, applications.** Saves/applications/reminders are read from `user_state`. **Follows,
  eligibility-check and readiness-check counts have no first-party table or event today**; they are not sensed. They become
  available if the producing workstreams emit `track("eligibility_check")` / `track("readiness_check")`, which flow through
  `event_count` with no code change here.
* **Learning and career activity**: only `learner_evidence` exists (0045). It is feature-detected; absent tables are listed in
  the sense report's `skippedSources`, never treated as zero. Other tables from other workstreams can be added as one more
  `growth_sense_*` function plus a mapper.
* **External adapters.** Implemented and connected: own sitemap. **Adapter defined, source not connected** (no signals are
  produced, and SQL refuses signals from them): Search Console (needs OAuth credentials), Bing Webmaster (needs an API key),
  provider changes (needs a change feed from the M3 change-intelligence workstream), per-channel distribution performance (needs
  channel API credentials), partner responses (recorded manually via `record_outreach`). `growth_sources.status` and
  `runExternalAdapters` report this honestly.

### Demand objects and priority

`normaliseDemandObject` (`src/domain/growth/normalize.ts`) is deterministic: Unicode folding, stopword removal, light stemming,
alias-based geography extraction (multi-word aware), rule-based lifecycle stage, sorted tokens. The dedupe key is
`intent|audience|geography|stage|entity`, so "Chevening deadline", "deadline for the Chevening?" and "chevening deadlines" are one
object, while a different country, audience or entity stays separate. Unknown dimensions stay `unknown`.

The priority score (`src/domain/growth/score.ts`) is a sum of terms, each listing the observation ids behind it and its formula:

* `volume:<metric>` = weight x min(log2(1 + sum of values), 8), weights: conversions 5, applications 4, saves 3, zero_results 3,
  content_gap 3, referrals 2, searches 1, external_mention 1, other 0.5, views 0.25. Unmet demand and committed actions outweigh passive views.
* `freshness` = 2 x 0.5^(age of newest observation / 14 days).
* `breadth` = 0.5 x min(distinct sources, 3).

Observations older than 90 days or dated in the future are excluded and listed in `excluded`. No observations in the window means the
score is **unknown (null)**, not zero. The database refuses a score whose terms do not sum to it, whose positive terms cite no
observation, or that cites an observation belonging to another demand object.

### G1 questions (`demand_report`, `src/domain/growth/intelligence.ts`)

`topQuestions` (what users ask for), `cannotFind` (zero-result share per term), `conversionDrops` (step rates over event signals;
a missing step is `null`, not 0), `emergingMarkets` (country/destination/field, recent vs prior window), `recurringQuestions`
(same normalised term on N distinct days), `contentNeedingUpdate` (provider change after last update, or stale with traffic),
`utilityToCreate` (unmet or recurring demand no existing asset covers). Every item carries the `signalIds` it was computed from.

### Why was this decision made

`explain_decision` returns the decision (kind, subject, rationale, outcome, decided_by/at), every evidence row with its
observation (metric, value, distinct users, date) and the signal behind it (kind, value, source slug and status), and the demand
objects involved with their score breakdowns. The chain is decision -> evidence -> observation -> signal -> source, all in
append-only or immutable-by-key tables.

## Verification status

See the workstream report. `tests/sql/growth-core.sql` and `tests/sql/growth-sensing.sql` run through
`scripts/rehearse-migrations.sh`; `tests/unit/growth-*.spec.ts` run in the Playwright `unit` project. The HTTP routes and the
pg_cron wiring have not been exercised against a hosted Supabase project.
