-- Control Room read models (0100-0103) asserted against fixture rows at a fixed as-of time. Everything is rolled back.
-- Covers: opportunity queue/funnel/reasons/coverage/deadline-not-found/failed sources, verification flags and changes, billing plan
-- states, learning pass rate and abandonment, career readiness and no_course, section isolation when one source is missing, k-anonymity
-- on every user-derived breakdown, and that no output contains a user id (uuid) or an email.
\set ON_ERROR_STOP on
begin;

create function pg_temp.u(i int) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid $$;
create function pg_temp.sid(c text) returns bigint language sql stable as $$ select id from public.opportunity_sources where cycle_id = c $$;
create function pg_temp.now0() returns timestamptz language sql immutable as $$ select '2026-10-01 12:00:00+00'::timestamptz $$;

-- ===== fixtures: users (profiles are created by the existing trigger; adjust their plan state afterwards)
insert into auth.users (id, email) select pg_temp.u(i), 'learner' || i || '@secret.test' from generate_series(1, 7) i;

-- ===== fixtures: collector queue and outcomes
insert into public.collected_posts (url, source, title, status, reason, first_seen, processed_at) values
  ('https://q.test/1', 's', 'q1', 'queued', null, pg_temp.now0() - interval '5 days', null),
  ('https://q.test/2', 's', 'q2', 'queued', null, pg_temp.now0() - interval '2 days', null),
  ('https://q.test/3', 's', 'q3', 'queued', null, pg_temp.now0() - interval '1 hour', null),
  ('https://a.test/1', 's', 'a1', 'added', null, pg_temp.now0() - interval '3 days', pg_temp.now0() - interval '2 days'),
  ('https://a.test/2', 's', 'a2', 'added', null, pg_temp.now0() - interval '3 days', pg_temp.now0() - interval '20 hours'),
  ('https://r.test/1', 's', 'r1', 'rejected', 'official page unreadable (404)', pg_temp.now0() - interval '4 days', pg_temp.now0() - interval '3 days'),
  ('https://r.test/2', 's', 'r2', 'rejected', 'official page unreadable (500)', pg_temp.now0() - interval '4 days', pg_temp.now0() - interval '3 days'),
  ('https://r.test/3', 's', 'r3', 'rejected', 'charges a fee', pg_temp.now0() - interval '40 days', pg_temp.now0() - interval '40 days'),
  ('https://d.test/1', 's', 'd1', 'duplicate', 'same title', pg_temp.now0() - interval '10 days', pg_temp.now0() - interval '9 days'),
  ('https://e.test/1', 's', 'e1', 'error', 'db: boom', pg_temp.now0() - interval '2 days', pg_temp.now0() - interval '1 day');

-- ===== fixtures: canonical inventory, sources, snapshots, health, flags, changes
insert into public.opportunity_providers (id, slug, name) values ('provider:cr', 'cr', 'CR');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:cr:p', 'provider:cr', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline, status) values
  ('cycle:cr-1', 'programme:cr:p', '1', 'cr-1', 'CR 1', 'https://example.org/one', (pg_temp.now0() + interval '30 days')::date, 'live'),
  ('cycle:cr-2', 'programme:cr:p', '2', 'cr-2', 'CR 2', 'https://example.org/two', (pg_temp.now0() - interval '3 days')::date, 'live'),
  ('cycle:cr-3', 'programme:cr:p', '3', 'cr-3', 'CR 3', 'https://example.org/three', null, 'live'),
  ('cycle:cr-4', 'programme:cr:p', '4', 'cr-4', 'CR 4', 'https://example.org/four', (pg_temp.now0() - interval '30 days')::date, 'expired');
insert into public.opportunity_sources (cycle_id, url, normalized_url, source_type, tier, is_official, status) values
  ('cycle:cr-1', 'https://example.org/one', 'https://example.org/one', 'official_owner', 1, true, 'unavailable'),
  ('cycle:cr-3', 'https://example.org/three', 'https://example.org/three', 'official_owner', 1, true, 'active');
insert into public.opportunity_source_snapshots (source_id, content_hash, fetched_at, http_status, available, structured_payload) values
  (pg_temp.sid('cycle:cr-1'), repeat('a', 64), pg_temp.now0() - interval '3 days', 200, true, '{"deadlineFound": false}'),
  (pg_temp.sid('cycle:cr-3'), repeat('b', 64), pg_temp.now0() - interval '20 days', 200, true, '{"deadlineFound": true}');
insert into public.source_health (source_id, health_state, consecutive_failures, last_failure_at, last_http_status) values (pg_temp.sid('cycle:cr-1'), 'unavailable', 3, pg_temp.now0() - interval '1 day', 503);
insert into public.source_fact_flags (cycle_id, fact_key, reason, source_id) values ('cycle:cr-1', 'deadline', 'deadline not found on the page', pg_temp.sid('cycle:cr-1'));
insert into public.opportunity_change_events (cycle_id, source_id, fact_key, old_value, new_value, change_type, materiality, detected_at) values
  ('cycle:cr-1', pg_temp.sid('cycle:cr-1'), 'deadline', '"2026-11-01"', '"2026-12-01"', 'deadline', 'material', pg_temp.now0() - interval '5 days'),
  ('cycle:cr-3', pg_temp.sid('cycle:cr-3'), 'status', '"live"', '"closed"', 'closed', 'critical', pg_temp.now0() - interval '40 days');

-- ===== fixtures: billing (7 learners: 6 free, 1 paid => the paid bucket is below the floor)
update public.profiles set paid_until = pg_temp.now0() + interval '10 days' where id = pg_temp.u(7);

-- ===== fixtures: learning (course A has 6 learners, course B has 2) and assessments
insert into public.learn_course_versions (slug, version, content_hash, title, lesson_ids, skills, pass_mark, project_required, item_count)
values ('course-a', '1.0.0', repeat('a', 64), 'Course A', array['l1'], array['ai.prompting'], 0.7, false, 10),
       ('course-b', '1.0.0', repeat('b', 64), 'Course B', array['l1'], array['ai.prompting'], 0.7, false, 10);
insert into public.learn_enrollments (user_id, slug, version, enrolled_at, last_seen_at)
select pg_temp.u(i), 'course-a', '1.0.0', pg_temp.now0() - interval '60 days', case when i <= 4 then pg_temp.now0() - interval '30 days' else pg_temp.now0() - interval '2 days' end from generate_series(1, 6) i;
insert into public.learn_enrollments (user_id, slug, version, enrolled_at, last_seen_at)
select pg_temp.u(i), 'course-b', '1.0.0', pg_temp.now0() - interval '5 days', pg_temp.now0() - interval '1 day' from generate_series(1, 2) i;
insert into public.learn_assessment_attempts (user_id, slug, version, seed, item_ids, status, started_at, submitted_at, correct, total, score, passed)
select pg_temp.u(i), 'course-a', '1.0.0', repeat('s', 16) || i, array['q1'], 'graded', pg_temp.now0() - interval '3 days', pg_temp.now0() - interval '3 days', 8, 10, 0.8, i <= 4 from generate_series(1, 5) i;

-- ===== fixtures: career (6 goals on role-a with latest snapshot no_course, 1 goal on role-b)
insert into public.career_goals (id, user_id, role_id) select ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, pg_temp.u(i), case when i <= 6 then 'role-a' else 'role-b' end from generate_series(1, 7) i;
insert into public.career_snapshots (user_id, goal_id, role_id, label, coverage, met_count, gap_count, unknown_count, nba_kind, nba_skill, framework_version, state_hash, computed_at)
select pg_temp.u(i), ('10000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, case when i <= 6 then 'role-a' else 'role-b' end,
       'Building', 40, 2, 3, 1, 'no_course', 'ai.prompting', 'v1', repeat('h', 20), pg_temp.now0() - interval '1 day' from generate_series(1, 7) i;
-- an OLDER snapshot with a different label for learner 1 must not be counted: only each goal's latest snapshot is.
insert into public.career_snapshots (user_id, goal_id, role_id, label, coverage, met_count, gap_count, unknown_count, nba_kind, nba_skill, framework_version, state_hash, computed_at)
values (pg_temp.u(1), '10000000-0000-0000-0000-000000000001', 'role-a', 'Ready', 90, 5, 0, 0, 'apply', null, 'v1', repeat('g', 20), pg_temp.now0() - interval '30 days');

do $$
declare
  o jsonb; v jsonb; b jsonb; l jsonb; c jsonb; m jsonb; g jsonb; d jsonb; p jsonb; t jsonb;
  now0 timestamptz := '2026-10-01 12:00:00+00';
  everything text;
begin
  o := public.control_room_opportunity(now0)->'metrics';
  assert (select count(*) from jsonb_each(o) e where e.value->>'state' <> 'ok') = 0, 'every opportunity metric is ok: ' || o::text;

  -- queue
  assert (o->'queue'->'value'->>'depth')::int = 3, 'queue depth 3';
  assert (o->'queue'->'value'->>'errors')::int = 1, 'one errored post';
  assert (o->'queue'->'value'->>'oldest_queued_age_hours')::numeric = 120.0, 'oldest queued is 5 days = 120 hours, got ' || (o->'queue'->'value'->>'oldest_queued_age_hours');

  -- last runs: last effects only
  assert (o->'last_runs'->'value'->>'process_last_processed_at')::timestamptz = now0 - interval '20 hours', 'last processed';
  assert (o->'last_runs'->'value'->>'discover_last_new_post_at')::timestamptz = now0 - interval '1 hour', 'last new post';
  assert (o->'last_runs'->'value'->>'recheck_last_snapshot_at')::timestamptz = now0 - interval '3 days', 'last snapshot';

  -- funnel windows: 1 day (processed within 24h): added 1 (20h ago), error 1 (1 day ago exactly = on the boundary, included); 7d: added 2, rejected 2, error 1
  assert (select (e->>'added')::int from jsonb_array_elements(o->'funnel'->'value') e where (e->>'days')::int = 1) = 1, 'added in 24h';
  assert (select (e->>'added')::int from jsonb_array_elements(o->'funnel'->'value') e where (e->>'days')::int = 7) = 2, 'added in 7d';
  assert (select (e->>'rejected')::int from jsonb_array_elements(o->'funnel'->'value') e where (e->>'days')::int = 7) = 2, 'rejected in 7d';
  assert (select (e->>'rejected')::int from jsonb_array_elements(o->'funnel'->'value') e where (e->>'days')::int = 30) = 2, 'the 40-day-old rejection is outside the 30d window';
  assert (select (e->>'duplicate')::int from jsonb_array_elements(o->'funnel'->'value') e where (e->>'days')::int = 30) = 1, 'duplicate in 30d';

  -- reasons group after the parenthetical tail is stripped
  assert (select (e->>'n')::int from jsonb_array_elements(o->'reasons_7d'->'value') e where e->>'reason' = 'official page unreadable') = 2, 'two unreadable rejections group together';
  assert not exists (select 1 from jsonb_array_elements(o->'reasons_30d'->'value') e where e->>'reason' = 'charges a fee'), 'out-of-window reason absent';

  -- cycles
  assert (o->'cycles'->'value'->>'live_total')::int = 3 and (o->'cycles'->'value'->>'live_open')::int = 2, 'three live, two still open';
  assert (o->'cycles'->'value'->>'live_past_deadline')::int = 1, 'one live cycle is past its deadline (stale)';
  assert (o->'cycles'->'value'->'by_status'->>'expired')::int = 1, 'one expired';

  -- recheck coverage: open live cycles are cr-1 (checked 3d ago) and cr-3 (checked 20d ago)
  assert (o->'recheck_coverage'->'value'->>'live_cycles')::int = 2, 'two open live cycles';
  assert (o->'recheck_coverage'->'value'->>'checked_7d')::int = 1 and (o->'recheck_coverage'->'value'->>'share_7d_pct')::numeric = 50.0, '7-day coverage 50%: ' || (o->'recheck_coverage')::text;
  assert (o->'recheck_coverage'->'value'->>'checked_30d')::int = 2 and (o->'recheck_coverage'->'value'->>'share_30d_pct')::numeric = 100.0, '30-day coverage 100%';

  -- observed deadline-not-found (latest snapshot per live cycle)
  assert (o->'deadline_not_found'->'value'->>'deadline_not_found')::int = 1 and (o->'deadline_not_found'->'value'->>'cycles_observed_30d')::int = 2, 'one of two observed cycles lacks its deadline';

  -- failed sources: host only
  assert (o->'failed_sources'->'value'->>'sources_unavailable')::int = 1, 'one unavailable source';
  assert o->'failed_sources'->'value'->'worst'->0->>'host' = 'example.org', 'host only';
  assert o::text !~ 'https?://example', 'no full source URL in the output';

  -- ===== verification
  v := public.control_room_verification(now0)->'metrics';
  assert (select count(*) from jsonb_each(v) e where e.value->>'state' <> 'ok') = 0, 'every verification metric ok: ' || v::text;
  assert (v->'sources'->'value'->>'total')::int = 2 and (v->'sources'->'value'->>'unavailable')::int = 1, 'sources';
  assert (v->'snapshots'->'value'->>'total')::int = 2 and (v->'snapshots'->'value'->>'last_30d')::int = 2, 'snapshots';
  assert (v->'open_flags'->'value'->>'open')::int = 1 and (v->'open_flags'->'value'->'by_fact'->>'deadline')::int = 1, 'one open deadline flag';
  assert (v->'material_changes_30d'->'value'->>'material')::int = 1 and (v->'material_changes_30d'->'value'->>'critical')::int = 0, 'only the in-window material change counts';
  assert (v->'cycles_verification'->'value'->>'strict_verified')::int = 0 and (v->'cycles_verification'->'value'->>'cycles')::int = 4, 'no cycle is strictly verified';

  -- ===== billing: plan states are user-derived => the single paid learner is hidden, total withheld
  b := public.control_room_billing(now0)->'metrics';
  assert b->'plan_states'->>'state' = 'ok', 'plan states ok: ' || b::text;
  assert (select (e->>'n')::int from jsonb_array_elements(b->'plan_states'->'value'->'rows') e where e->>'label' = 'free') = 7 - 1, 'six free learners shown';
  assert not exists (select 1 from jsonb_array_elements(b->'plan_states'->'value'->'rows') e where e->>'label' = 'plus_paid'), 'a bucket of 1 is never shown';
  assert (b->'plan_states'->'value'->>'hidden_buckets')::int = 1 and b->'plan_states'->'value'->'total' = 'null'::jsonb, 'hidden bucket reported without a total';
  assert b->'webhooks'->'value'->>'recorded_total' = '0', 'recorded webhook count is a real zero when the table is empty';
  assert b->'recurring'->>'state' in ('ok', 'not_connected'), 'recurring billing is ok or honestly not connected';

  -- ===== learning
  l := public.control_room_learning(now0)->'metrics';
  assert (select count(*) from jsonb_each(l) e where e.value->>'state' <> 'ok') = 0, 'every learning metric ok: ' || l::text;
  assert (select count(*) from jsonb_array_elements(l->'enrollments_by_course'->'value'->'rows')) = 1, 'only course A (6 learners) is shown';
  assert l->'enrollments_by_course'->'value'->'rows'->0->>'label' = 'course-a', 'course A';
  assert (l->'enrollments_by_course'->'value'->>'hidden_buckets')::int = 1, 'course B (2 learners) is hidden';
  assert l::text !~ 'course-b', 'the hidden course is not named anywhere in the output';
  assert (l->'enrollment_totals'->'value'->'learners'->>'n')::int = 6, 'six distinct learners';
  -- 5 graded attempts in window, 4 passed => 80.0%
  assert (select (e->>'pass_rate_pct')::numeric from jsonb_array_elements(l->'assessments'->'value'->'windows') e where (e->>'days')::int = 30) = 80.0, 'pass rate 80%';
  -- abandonment: learners 1-4 last seen 30 days ago, no completion
  assert (l->'abandonment'->'value'->'inactive_14d'->>'suppressed')::boolean, '4 inactive learners is below the floor and must be suppressed';

  -- ===== career
  c := public.control_room_career(now0)->'metrics';
  assert (select count(*) from jsonb_each(c) e where e.value->>'state' <> 'ok') = 0, 'every career metric ok: ' || c::text;
  assert (select (e->>'n')::int from jsonb_array_elements(c->'goals_by_role'->'value'->'rows') e where e->>'label' = 'role-a') = 6, 'six role-a goals';
  assert not exists (select 1 from jsonb_array_elements(c->'goals_by_role'->'value'->'rows') e where e->>'label' = 'role-b'), 'role-b (1 goal) hidden';
  assert (select (e->>'n')::int from jsonb_array_elements(c->'readiness_labels'->'value'->'rows') e where e->>'label' = 'Building') = 7 and not exists (select 1 from jsonb_array_elements(c->'readiness_labels'->'value'->'rows') e where e->>'label' = 'Ready'),
    'readiness uses only each goal''s latest snapshot (7 Building, the older Ready is ignored)';
  assert (c->'no_course'->'value'->'goals'->>'n')::int = 7, 'seven goals recommend no_course';
  assert c->'no_course'->'value'->'by_skill'->'rows'->0->>'label' = 'ai.prompting', 'content-gap skill listed';
  assert (c->'interview_practice'->'value'->'sessions_total'->>'n')::int = 0, 'no interview sessions: a real zero';

  -- ===== mastery / growth / discovery run clean on an empty database
  m := public.control_room_mastery(now0)->'metrics';
  assert (select count(*) from jsonb_each(m) e where e.value->>'state' <> 'ok') = 0, 'every mastery metric ok: ' || m::text;
  assert jsonb_array_length(m->'acceptance_by_authority'->'value') = 0, 'no authority has 5 decisions';
  g := public.control_room_growth(now0)->'metrics';
  assert (select count(*) from jsonb_each(g) e where e.value->>'state' = 'unavailable') = 0, 'no growth metric errors: ' || g::text;
  d := public.control_room_discovery(now0)->'metrics';
  assert d->'indexnow'->>'state' = 'ok', 'indexnow ledger readable';
  p := public.control_room_platform(now0)->'metrics';
  assert p->'errors_by_release'->>'state' = 'ok', 'errors by release readable';
  assert p->'cron_scheduler'->>'state' in ('not_connected', 'ok', 'unavailable'), 'cron ledger state is explicit';

  -- ===== privacy: no user id and no email anywhere in any section output
  everything := o::text || v::text || b::text || l::text || c::text || m::text || g::text || d::text || p::text;
  assert everything !~* '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'no uuid in output';
  assert everything !~* '@secret\.test', 'no email in output';

  -- ===== section isolation: removing one source blanks only the metrics that read it
  alter table public.collector_state rename to collector_state_hidden;
  o := public.control_room_opportunity(now0)->'metrics';
  assert o->'last_runs'->>'state' = 'not_connected' and o->'last_runs'->'missing' = '["public.collector_state"]'::jsonb, 'missing source is not_connected: ' || (o->'last_runs')::text;
  assert not (o->'last_runs' ? 'value'), 'no value invented for a missing source';
  assert o->'queue'->>'state' = 'ok' and (o->'queue'->'value'->>'depth')::int = 3, 'other metrics unaffected';
end $$;
rollback;
