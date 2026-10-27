-- ===== 0092_twin_events =====
begin;
-- 0092_twin_events: one read projection of dated learner facts, for the Career Twin's "what changed" (M17). Additive; stores nothing.
--
-- What it is: a VIEW that unions facts other modules already recorded, each with the timestamp THEY recorded:
--   evidence_recorded    a row of the evidence ledger (ref = skill id, detail = evidence kind). Lesson-completed rows are left out because
--                        lesson_passed already says it, one row per lesson, and the Twin groups those per course.
--   lesson_passed        first time a lesson checkpoint was passed (ref = course slug, detail = lesson id)
--   course_started       enrolment (ref = course slug, detail = version)
--   course_completed     server-verified completion (ref = course slug, detail = version)
--   interview_completed  a completed practice interview session (ref = opportunity slug or role id, detail = kind)
-- It never invents or compares values, so "nothing changed" is simply "no rows in the window". It is NOT a source of truth: the ledger and the
-- progress tables stay authoritative, and nothing reads this view to decide completion, evidence or eligibility.
--
-- Access: security_invoker, so row level security on every underlying table decides what is visible. A signed-in learner reads only their own
-- rows; the server (service role) reads one learner's rows by filtering on that learner's authenticated id.
--
-- Rollback: drop view public.twin_events;

create or replace view public.twin_events with (security_invoker = true) as
  select e.user_id, 'evidence_recorded'::text as kind, e.at as occurred_at, e.skill as ref, e.kind as detail
  from public.learner_evidence e
  where e.kind <> 'lesson_completed'
  union all
  select p.user_id, 'lesson_passed', p.first_passed_at, p.slug, p.lesson_id
  from public.learn_lesson_progress p
  where p.passed and p.first_passed_at is not null
  union all
  select n.user_id, 'course_started', n.enrolled_at, n.slug, n.version
  from public.learn_enrollments n
  union all
  select c.user_id, 'course_completed', c.completed_at, c.slug, c.version
  from public.learn_course_completions c
  union all
  select s.user_id, 'interview_completed', s.completed_at, coalesce(s.opportunity_slug, s.role_id, s.kind), s.kind
  from public.launch_interview_sessions s
  where s.status = 'completed' and s.completed_at is not null;

revoke all on public.twin_events from public, anon, authenticated;
grant select on public.twin_events to authenticated, service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000042', '0092_twin_events') on conflict do nothing;
commit;

-- ===== 0096_provenance_admin_read_models =====
begin;
-- 0096_provenance_admin_read_models (M12 UI and trust layer): aggregate read models for the editors' source console.
-- Additive: two views, nothing else. Both are security_invoker, so they read only what the calling role may already read,
-- and both are revoked from every client role: only the service role (the admin API, after its admin check) can select.
--
--   provenance_source_overview       one row: sources by status and health, never-checked, oldest check, recheck queue depth,
--                                    open fact flags, correction queue. Lets the console show totals without paging whole tables.
--   provenance_stale_verification    live cycles that are strictly verified but whose active sources were last checked more
--                                    than 30 days ago (or never). A prompt for editors to re-verify; it changes nothing.
--
-- "Due for recheck" here is the console's definition (an active source of a live cycle not checked in the last 24 hours, or never
-- checked). It describes the backlog; it is not the scheduler's own rule.
--
-- Rollback: drop view public.provenance_stale_verification; drop view public.provenance_source_overview;

create or replace view public.provenance_stale_verification with (security_invoker = true) as
select s.cycle_id,
       c.title,
       c.deadline,
       max(src.last_checked_at) as newest_check_at,
       case when max(src.last_checked_at) is null then null else (current_date - (max(src.last_checked_at))::date) end as days_since_check
  from public.opportunity_cycle_editorial_state s
  join public.opportunity_cycles c on c.id = s.cycle_id
  left join public.opportunity_sources src on src.cycle_id = s.cycle_id and src.status = 'active'
 where s.strict_verified and c.status = 'live'
 group by s.cycle_id, c.title, c.deadline
having max(src.last_checked_at) is null or max(src.last_checked_at) < now() - interval '30 days';

create or replace view public.provenance_source_overview with (security_invoker = true) as
select
  (select count(*) from public.opportunity_sources)                                              as sources_total,
  (select count(*) from public.opportunity_sources where status = 'active')                      as sources_active,
  (select count(*) from public.opportunity_sources where status = 'unavailable')                 as sources_unavailable,
  (select count(*) from public.opportunity_sources where status = 'redirected')                  as sources_redirected,
  (select count(*) from public.opportunity_sources where status = 'retired')                     as sources_retired,
  (select count(*) from public.source_health where health_state = 'healthy')                     as health_healthy,
  (select count(*) from public.source_health where health_state = 'degraded')                    as health_degraded,
  (select count(*) from public.source_health where health_state = 'unavailable')                 as health_unavailable,
  (select count(*) from public.source_health where health_state = 'restored')                    as health_restored,
  (select count(*) from public.source_health where health_state = 'redirected')                  as health_redirected,
  (select count(*) from public.source_health where health_state = 'replaced')                    as health_replaced,
  (select count(*) from public.source_health where health_state = 'expired')                     as health_expired,
  (select count(*) from public.opportunity_sources s
     where s.status = 'active' and not exists (select 1 from public.source_health h where h.source_id = s.id)) as active_without_health,
  (select count(*) from public.opportunity_sources where status = 'active' and last_checked_at is null) as never_checked,
  (select min(last_checked_at) from public.opportunity_sources where status = 'active')           as oldest_check_at,
  (select count(*) from public.opportunity_sources s join public.opportunity_cycles c on c.id = s.cycle_id
     where s.status = 'active' and c.status = 'live' and (s.last_checked_at is null or s.last_checked_at < now() - interval '24 hours')) as due_for_recheck,
  (select count(*) from public.source_fact_flags where flag_state = 'open')                      as open_flags,
  (select count(*) from public.source_corrections where state in ('submitted', 'under_review'))  as corrections_waiting,
  (select count(*) from public.source_corrections c
     where c.state = 'accepted' and c.cycle_id is not null
       and not exists (select 1 from public.source_audit_log a where a.subject_type = 'correction' and a.subject_id = c.id::text and a.action = 'applied')) as corrections_accepted_unapplied,
  (select count(*) from public.provenance_stale_verification)                                    as stale_verified_cycles,
  now()                                                                                          as generated_at;

revoke all on public.provenance_stale_verification, public.provenance_source_overview from public, anon, authenticated;
grant select on public.provenance_stale_verification, public.provenance_source_overview to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000043', '0096_provenance_admin_read_models') on conflict do nothing;
commit;

-- ===== 0097_provenance_apply_correction =====
begin;
-- 0097_provenance_apply_correction (M12 UI and trust layer): the last step of the provider correction workflow.
-- Additive: one security-definer function, service role only.
--
-- Workflow so far (0040, 0043): a claim is submitted -> an editor reviews it -> accepting it opens a fact-level review flag.
-- Nothing yet turned an accepted claim into evidence. This function does, through the EXISTING M3 evidence gate
-- (private.m3_record_fact_evidence), and nowhere else:
--   * only an ACCEPTED correction that names a listing can be applied;
--   * the evidence must come from an OFFICIAL source (tier 1 or 2) that belongs to that same listing; a snapshot, if given,
--     must belong to that source;
--   * the evidence is recorded as 'supported' / 'reviewed'. It is never 'verified': strict verification stays an editorial
--     decision through the M3 strict gate, and the listing's own facts are not edited here;
--   * the correction's open review flag is cleared with the editor as actor;
--   * idempotent: applying twice returns the first evidence id and writes nothing more;
--   * audited in public.source_audit_log (action 'applied') with the evidence id.
--
-- Rollback: drop function public.provenance_apply_correction(bigint, bigint, bigint, text, text);

create or replace function public.provenance_apply_correction(p_correction_id bigint, p_source_id bigint, p_snapshot_id bigint, p_actor_ref text, p_note text)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r public.source_corrections%rowtype;
  s public.opportunity_sources%rowtype;
  v_prev bigint;
  v_evidence bigint;
begin
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null or nullif(pg_catalog.btrim(p_note), '') is null then
    raise exception 'applying a correction needs an editorial actor and a note';
  end if;
  select * into r from public.source_corrections where id = p_correction_id for update;
  if not found then raise exception 'Unknown correction %', p_correction_id; end if;

  select (a.detail->>'evidence_id')::bigint into v_prev
    from public.source_audit_log a
   where a.subject_type = 'correction' and a.subject_id = p_correction_id::text and a.action = 'applied'
   order by a.id limit 1;
  if v_prev is not null then return v_prev; end if;

  if r.state <> 'accepted' then raise exception 'only an accepted correction can be applied'; end if;
  if r.cycle_id is null then raise exception 'a correction that names no listing has no evidence to record'; end if;

  select * into s from public.opportunity_sources where id = p_source_id;
  if not found then raise exception 'Unknown source %', p_source_id; end if;
  if s.cycle_id is distinct from r.cycle_id then raise exception 'the source does not belong to the correction''s listing'; end if;
  if not s.is_official or s.tier > 2 then raise exception 'evidence must come from an official source (tier 1 or 2)'; end if;
  if p_snapshot_id is not null then
    perform 1 from public.opportunity_source_snapshots where id = p_snapshot_id and source_id = p_source_id;
    if not found then raise exception 'the snapshot does not belong to the source'; end if;
  end if;

  v_evidence := private.m3_record_fact_evidence(r.cycle_id, r.fact_key, r.claimed_value, p_source_id, p_snapshot_id, 'supported', 'reviewed', p_actor_ref, p_note, null);

  update public.source_fact_flags
     set flag_state = 'cleared', cleared_at = pg_catalog.now(), cleared_by = p_actor_ref,
         clear_note = left('evidence recorded from correction #' || r.id::text || ': ' || p_note, 1000)
   where cycle_id = r.cycle_id and fact_key = r.fact_key and flag_state = 'open'
     and reason = 'accepted provider correction #' || r.id::text || ' awaits evidence review';

  perform private.source_audit('correction', p_correction_id::text, 'applied', p_actor_ref,
    pg_catalog.jsonb_build_object('evidence_id', v_evidence, 'source_id', p_source_id, 'snapshot_id', p_snapshot_id));
  return v_evidence;
end;
$$;

revoke all on function public.provenance_apply_correction(bigint, bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.provenance_apply_correction(bigint, bigint, bigint, text, text) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000044', '0097_provenance_apply_correction') on conflict do nothing;
commit;

-- ===== 0100_controlroom_helpers_opportunity =====
begin;
-- Control Room expansion (M4 extension): read-model helpers and the OPPORTUNITY INTELLIGENCE section.
--
-- Every public.control_room_* function is a read-only, SECURITY INVOKER, service-role-only aggregate. None returns a user id,
-- an email or any free text a user wrote. Each metric inside a section is evaluated through control_room_probe so that:
--   * a missing table (unapplied migration, not-yet-built workstream) yields {"state":"not_connected","missing":[...]}
--     and NEVER a zero that looks like a measurement;
--   * any other failure (including a timeout cancelled by the caller) yields {"state":"unavailable","reason":...} for that
--     one metric while every other metric in the section still returns.
-- User-derived breakdowns go through control_room_floor_rows / control_room_floor_n (k-anonymity floor 5).
--
-- Rollback (additive only): drop function if exists public.control_room_opportunity(timestamptz), public.control_room_probe(text, text[], timestamptz),
--   public.control_room_floor_rows(jsonb, text), public.control_room_floor_n(bigint), public.control_room_k_floor();

create or replace function public.control_room_k_floor() returns int
language sql immutable set search_path = pg_catalog as $$ select 5 $$;

-- Scalar floor for a user-derived count: 0 and >=k are shown; 1..k-1 are suppressed (never shown as a number).
create or replace function public.control_room_floor_n(p_n bigint) returns jsonb
language sql immutable set search_path = pg_catalog, public as $$
  select case
    when p_n is null then jsonb_build_object('n', null, 'suppressed', false)
    when p_n = 0 or p_n >= public.control_room_k_floor() then jsonb_build_object('n', p_n, 'suppressed', false)
    else jsonb_build_object('n', null, 'suppressed', true, 'below', public.control_room_k_floor())
  end $$;

-- Breakdown floor. Input: jsonb array of objects that each carry a count under p_key. Buckets below k are removed (not merged,
-- not rounded) and only their NUMBER is reported. The total is published only when nothing was hidden, so a hidden bucket
-- cannot be recovered by subtraction.
create or replace function public.control_room_floor_rows(p_rows jsonb, p_key text default 'n') returns jsonb
language sql immutable set search_path = pg_catalog, public as $$
  with r as (select e as obj, (e ->> p_key)::numeric as n from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) e where (e ->> p_key)::numeric > 0)
  select jsonb_build_object(
    'k', public.control_room_k_floor(),
    'rows', coalesce((select jsonb_agg(obj order by n desc, obj ->> 'label') from r where n >= public.control_room_k_floor()), '[]'::jsonb),
    'hidden_buckets', (select count(*) from r where n < public.control_room_k_floor()),
    'total', case when exists (select 1 from r where n < public.control_room_k_floor()) then null else (select coalesce(sum(n), 0) from r) end
  ) $$;

-- Metric probe. p_sql must return exactly one jsonb value and may reference $1 (the as-of timestamp). p_required lists the
-- relations (schema-qualified) it reads; if any is missing the metric is "not_connected".
create or replace function public.control_room_probe(p_sql text, p_required text[] default '{}', p_now timestamptz default now()) returns jsonb
language plpgsql stable security invoker set search_path = pg_catalog, public as $$
declare
  v jsonb;
  t text;
  missing text[] := '{}';
begin
  foreach t in array coalesce(p_required, '{}') loop
    if to_regclass(t) is null then missing := missing || t; end if;
  end loop;
  if cardinality(missing) > 0 then
    return jsonb_build_object('state', 'not_connected', 'missing', to_jsonb(missing));
  end if;
  begin
    execute p_sql into v using p_now;
    return jsonb_build_object('state', 'ok', 'value', coalesce(v, 'null'::jsonb));
  exception
    when query_canceled then return jsonb_build_object('state', 'unavailable', 'reason', 'query timed out');
    when others then return jsonb_build_object('state', 'unavailable', 'reason', left(sqlerrm, 200));
  end;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- OPPORTUNITY INTELLIGENCE
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_opportunity(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- Queue depth and the oldest queued post (collected_posts.status = 'queued' | 'error' are the only rows read).
    'queue', public.control_room_probe($q$
      select jsonb_build_object(
        'depth', count(*) filter (where status = 'queued'),
        'errors', count(*) filter (where status = 'error'),
        'oldest_queued_first_seen', min(first_seen) filter (where status = 'queued'),
        'oldest_queued_age_hours', round((extract(epoch from ($1 - min(first_seen) filter (where status = 'queued'))) / 3600.0)::numeric, 1))
      from public.collected_posts where status in ('queued', 'error')
    $q$, array['public.collected_posts'], p_now),

    -- Last observable effect of each collector stage. A run that finds or confirms nothing leaves no row, so these are
    -- "last time the stage changed data", not heartbeats.
    'last_runs', public.control_room_probe($q$
      select jsonb_build_object(
        'discover_last_new_post_at', (select max(first_seen) from public.collected_posts),
        'process_last_processed_at', (select max(processed_at) from public.collected_posts),
        'recheck_last_snapshot_at', (select max(fetched_at) from public.opportunity_source_snapshots),
        'collector_state_changed_at', (select changed_at from public.collector_state order by id limit 1),
        'collector_deployed_at', (select deployed_at from public.collector_state order by id limit 1))
    $q$, array['public.collected_posts', 'public.opportunity_source_snapshots', 'public.collector_state'], p_now),

    -- Candidate outcomes by processing time over 1, 7 and 30 days.
    'funnel', public.control_room_probe($q$
      select coalesce(jsonb_agg(jsonb_build_object('days', w.d, 'added', x.added, 'rejected', x.rejected, 'duplicate', x.duplicate, 'error', x.error) order by w.d), '[]'::jsonb)
      from (values (1), (7), (30)) w(d)
      cross join lateral (
        select count(*) filter (where status = 'added') as added, count(*) filter (where status = 'rejected') as rejected,
               count(*) filter (where status = 'duplicate') as duplicate, count(*) filter (where status = 'error') as error
        from public.collected_posts
        where processed_at >= $1 - make_interval(days => w.d) and status <> 'queued') x
    $q$, array['public.collected_posts'], p_now),

    -- Rejection / duplicate / error reasons. The free-text tail in parentheses (HTTP status, kind) is stripped so reasons group.
    'reasons_7d', public.control_room_probe(replace($q$
      select coalesce(jsonb_agg(jsonb_build_object('status', status, 'reason', reason, 'n', n) order by n desc, reason), '[]'::jsonb)
      from (select status, left(regexp_replace(coalesce(reason, '(none recorded)'), '\s*\(.*\)\s*$', ''), 80) as reason, count(*) as n
            from public.collected_posts
            where processed_at >= $1 - interval '%DAYS% days' and status in ('rejected', 'duplicate', 'error')
            group by 1, 2 order by n desc limit 15) t
    $q$, '%DAYS%', '7'), array['public.collected_posts'], p_now),
    'reasons_30d', public.control_room_probe(replace($q$
      select coalesce(jsonb_agg(jsonb_build_object('status', status, 'reason', reason, 'n', n) order by n desc, reason), '[]'::jsonb)
      from (select status, left(regexp_replace(coalesce(reason, '(none recorded)'), '\s*\(.*\)\s*$', ''), 80) as reason, count(*) as n
            from public.collected_posts
            where processed_at >= $1 - interval '%DAYS% days' and status in ('rejected', 'duplicate', 'error')
            group by 1, 2 order by n desc limit 15) t
    $q$, '%DAYS%', '30'), array['public.collected_posts'], p_now),

    -- Canonical cycles. "live_past_deadline" = status live although the recorded deadline date has passed (stale, awaiting expiry).
    'cycles', public.control_room_probe($q$
      select jsonb_build_object(
        'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.opportunity_cycles group by 1) s),
        'live_total', count(*) filter (where status = 'live'),
        'live_open', count(*) filter (where status = 'live' and (deadline is null or deadline >= $1::date)),
        'live_past_deadline', count(*) filter (where status = 'live' and deadline < $1::date),
        'live_without_deadline', count(*) filter (where status = 'live' and deadline is null))
      from public.opportunity_cycles
    $q$, array['public.opportunity_cycles'], p_now),

    -- The collector's own listing table (what the public catalogue is built from).
    'listings', public.control_room_probe($q$
      select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.collected_opportunities group by 1) s
    $q$, array['public.collected_opportunities'], p_now),

    -- Re-check coverage: share of live, still-open cycles with at least one source snapshot in the last 7 / 30 days.
    'recheck_coverage', public.control_room_probe($q$
      with live as (select id from public.opportunity_cycles where status = 'live' and (deadline is null or deadline >= $1::date)),
      chk as (
        select l.id, max(sn.fetched_at) as last_at
        from live l join public.opportunity_sources s on s.cycle_id = l.id
        join public.opportunity_source_snapshots sn on sn.source_id = s.id
        where sn.fetched_at >= $1 - interval '30 days' group by l.id)
      select jsonb_build_object(
        'live_cycles', (select count(*) from live),
        'checked_7d', count(*) filter (where last_at >= $1 - interval '7 days'),
        'checked_30d', count(*),
        'share_7d_pct', round(100.0 * count(*) filter (where last_at >= $1 - interval '7 days') / nullif((select count(*) from live), 0), 1),
        'share_30d_pct', round(100.0 * count(*) / nullif((select count(*) from live), 0), 1))
      from chk
    $q$, array['public.opportunity_cycles', 'public.opportunity_sources', 'public.opportunity_source_snapshots'], p_now),

    -- Observed "deadline not found": the most recent snapshot (last 30 days) of a live cycle was readable but the recorded deadline was not on the page.
    'deadline_not_found', public.control_room_probe($q$
      with latest as (
        select distinct on (s.cycle_id) s.cycle_id, sn.available, sn.structured_payload ->> 'deadlineFound' as deadline_found
        from public.opportunity_sources s
        join public.opportunity_cycles c on c.id = s.cycle_id and c.status = 'live'
        join public.opportunity_source_snapshots sn on sn.source_id = s.id
        where sn.fetched_at >= $1 - interval '30 days'
        order by s.cycle_id, sn.fetched_at desc)
      select jsonb_build_object(
        'cycles_observed_30d', count(*),
        'deadline_not_found', count(*) filter (where available and deadline_found = 'false'),
        'unreadable', count(*) filter (where not available))
      from latest
    $q$, array['public.opportunity_cycles', 'public.opportunity_sources', 'public.opportunity_source_snapshots'], p_now),

    -- Failed sources: provenance sources marked unavailable plus the source-health ledger. Hosts only, never full URLs.
    'failed_sources', public.control_room_probe($q$
      select jsonb_build_object(
        'sources_unavailable', (select count(*) from public.opportunity_sources where status = 'unavailable'),
        'health_states', (select coalesce(jsonb_object_agg(health_state, n), '{}'::jsonb) from (select health_state, count(*) as n from public.source_health group by 1) h),
        'worst', (select coalesce(jsonb_agg(w), '[]'::jsonb) from (
          select jsonb_build_object('cycle_id', s.cycle_id, 'host', split_part(regexp_replace(s.url, '^https?://', ''), '/', 1),
                 'health_state', h.health_state, 'consecutive_failures', h.consecutive_failures,
                 'last_failure_at', h.last_failure_at, 'last_http_status', h.last_http_status) as w
          from public.source_health h join public.opportunity_sources s on s.id = h.source_id
          where h.health_state in ('unavailable', 'degraded')
          order by h.consecutive_failures desc, h.last_failure_at desc nulls last limit 10) x))
    $q$, array['public.opportunity_sources', 'public.source_health'], p_now)
  ));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000045', '0100_controlroom_helpers_opportunity') on conflict do nothing;
commit;

-- ===== 0101_controlroom_verification_billing_platform =====
begin;
-- Control Room expansion: VERIFICATION, BILLING (aggregate only) and PLATFORM HEALTH read models.
-- Same contract as 0100: read-only, service-role-only, per-metric probe isolation, no user ids, no free text.
-- Rollback: drop function if exists public.control_room_verification(timestamptz), public.control_room_billing(timestamptz), public.control_room_platform(timestamptz);

-- ---------------------------------------------------------------------------------------------------------------------
-- VERIFICATION (M3 provenance, evidence, flags, change history)
-- "Stale verification" is a REPORTING threshold (a strict-verified cycle whose verified_at is older than 90 days, or a cycle
-- already in reverify_required). It never changes a verification state.
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_verification(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'sources', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'unavailable', count(*) filter (where status = 'unavailable'),
        'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.opportunity_sources group by 1) s),
        'by_tier', (select coalesce(jsonb_object_agg('tier_' || tier, n), '{}'::jsonb) from (select tier, count(*) as n from public.opportunity_sources group by 1) s))
      from public.opportunity_sources
    $q$, array['public.opportunity_sources'], p_now),

    'snapshots', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'last_30d', count(*) filter (where fetched_at >= $1 - interval '30 days'),
        'unreadable_30d', count(*) filter (where fetched_at >= $1 - interval '30 days' and not available),
        'latest_fetched_at', max(fetched_at))
      from public.opportunity_source_snapshots
    $q$, array['public.opportunity_source_snapshots'], p_now),

    'evidence', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'cycles_with_evidence', count(distinct cycle_id),
        'by_evidence_status', (select coalesce(jsonb_object_agg(evidence_status, n), '{}'::jsonb) from (select evidence_status, count(*) as n from public.opportunity_fact_evidence group by 1) s),
        'by_review_state', (select coalesce(jsonb_object_agg(review_state, n), '{}'::jsonb) from (select review_state, count(*) as n from public.opportunity_fact_evidence group by 1) s))
      from public.opportunity_fact_evidence
    $q$, array['public.opportunity_fact_evidence'], p_now),

    'cycles_verification', public.control_room_probe($q$
      select jsonb_build_object(
        'cycles', count(*),
        'strict_verified', count(*) filter (where strict_verified),
        'stale_verified_90d', count(*) filter (where strict_verified and verified_at < $1 - interval '90 days'),
        'reverify_required', count(*) filter (where editorial_state = 'reverify_required'),
        'source_unavailable', count(*) filter (where editorial_state = 'source_unavailable'),
        'by_state', (select coalesce(jsonb_object_agg(editorial_state, n), '{}'::jsonb) from (select editorial_state, count(*) as n from public.opportunity_cycle_editorial_state group by 1) s))
      from public.opportunity_cycle_editorial_state
    $q$, array['public.opportunity_cycle_editorial_state'], p_now),

    'open_flags', public.control_room_probe($q$
      select jsonb_build_object(
        'open', count(*),
        'oldest_raised_at', min(raised_at),
        'cycles_affected', count(distinct cycle_id),
        'by_fact', (select coalesce(jsonb_object_agg(fact_key, n), '{}'::jsonb) from (select fact_key, count(*) as n from public.source_fact_flags where flag_state = 'open' group by 1) s))
      from public.source_fact_flags where flag_state = 'open'
    $q$, array['public.source_fact_flags'], p_now),

    'material_changes_30d', public.control_room_probe($q$
      select jsonb_build_object(
        'material', count(*) filter (where materiality = 'material'),
        'critical', count(*) filter (where materiality = 'critical'),
        'cycles_affected', count(distinct cycle_id) filter (where materiality in ('material', 'critical')),
        'by_type', (select coalesce(jsonb_object_agg(change_type, n), '{}'::jsonb) from (
           select change_type, count(*) as n from public.opportunity_change_events
           where detected_at >= $1 - interval '30 days' and materiality in ('material', 'critical') group by 1) s))
      from public.opportunity_change_events where detected_at >= $1 - interval '30 days'
    $q$, array['public.opportunity_change_events'], p_now)
  ));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- BILLING (aggregate only). No reference, user id, subscription code, customer code, amount per person or card data is read.
-- The recurring-subscription tables (migration 0036) may be unapplied: that is reported as not_connected, which the UI
-- words as "recurring billing not enabled".
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_billing(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- Plan state mirrors my_plan(): paid_until in the future => paid; else plan = plus and not past plus_until => by plus_source; else lapsed / free.
    'plan_states', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select case
              when paid_until > $1 then 'plus_paid'
              when plan = 'plus' and (plus_until is null or plus_until > $1) then 'plus_' || coalesce(plus_source, 'unspecified')
              when plan = 'plus' or paid_until is not null then 'lapsed'
              else 'free' end as label, count(*) as n
            from public.profiles group by 1) t
    $q$, array['public.profiles'], p_now),

    'payments_by_status', public.control_room_probe($q$
      select jsonb_build_object(
        'days_30', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.payments where created_at >= $1 - interval '30 days' group by 1) s), '[]'::jsonb)),
        'days_7', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.payments where created_at >= $1 - interval '7 days' group by 1) s), '[]'::jsonb)),
        'latest_paid_at', (select max(paid_at) from public.payments))
    $q$, array['public.payments'], p_now),

    'recurring', public.control_room_probe($q$
      select jsonb_build_object(
        'plans_active', (select count(*) from public.billing_plans where active),
        'subscriptions', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.billing_subscriptions group by 1) s), '[]'::jsonb)))
    $q$, array['public.billing_subscriptions', 'public.billing_plans'], p_now),

    'webhooks', public.control_room_probe($q$
      select jsonb_build_object(
        'recorded_total', count(*),
        'last_received_at', max(received_at),
        'outcomes_7d', (select coalesce(jsonb_object_agg(outcome, n), '{}'::jsonb) from (
           select outcome, count(*) as n from public.billing_webhook_events where received_at >= $1 - interval '7 days' group by 1) s))
      from public.billing_webhook_events
    $q$, array['public.billing_webhook_events'], p_now)
  ));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- PLATFORM HEALTH: errors by release (no messages, stacks, paths or user agents), the pg_cron scheduler ledger when readable,
-- and the last observable effect of each scheduled job. A cron run recorded as "succeeded" means the scheduler's HTTP call was
-- made, not that the job's work succeeded.
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_platform(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'errors_by_release', public.control_room_probe($q$
      select jsonb_build_object(
        'total_24h', (select count(*) from public.error_events where at >= $1 - interval '24 hours'),
        'total_7d', (select count(*) from public.error_events where at >= $1 - interval '7 days'),
        'releases', (select coalesce(jsonb_agg(r order by (r ->> 'errors_7d')::int desc), '[]'::jsonb) from (
          select jsonb_build_object(
                   'release', coalesce(left(git_sha, 12), left(deployment_id, 24), 'unknown'),
                   'errors_7d', count(*), 'distinct_errors', count(distinct hash), 'last_seen', max(at)) as r
          from public.error_events where at >= $1 - interval '7 days'
          group by coalesce(left(git_sha, 12), left(deployment_id, 24), 'unknown')
          order by count(*) desc limit 10) x))
    $q$, array['public.error_events'], p_now),

    -- pg_cron ledger (schema cron). Needs read access to cron.job and cron.job_run_details; otherwise not_connected / unavailable.
    'cron_scheduler', public.control_room_probe($q$
      select coalesce(jsonb_agg(jsonb_build_object('job', j.jobname, 'schedule', j.schedule, 'active', j.active,
               'last_start', r.start_time, 'last_status', r.status) order by j.jobname), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.start_time, d.status from cron.job_run_details d
                         where d.jobid = j.jobid and d.start_time >= $1 - interval '7 days'
                         order by d.start_time desc limit 1) r on true
    $q$, array['cron.job', 'cron.job_run_details'], p_now),

    -- Last observable effect per job, from the tables each job writes. One probe per source so a missing table only blanks its own row.
    'effects', jsonb_build_object(
      'discover', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(first_seen)) from public.collected_posts$q$, array['public.collected_posts'], p_now),
      'process', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(processed_at)) from public.collected_posts$q$, array['public.collected_posts'], p_now),
      'recheck', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(fetched_at)) from public.opportunity_source_snapshots$q$, array['public.opportunity_source_snapshots'], p_now),
      'growth', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(updated_at)) from public.growth_runs$q$, array['public.growth_runs'], p_now),
      'authority', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(coalesce(finished_at, started_at))) from public.authority_compile_runs$q$, array['public.authority_compile_runs'], p_now),
      'distribution', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(updated_at)) from public.growth_distribution_jobs$q$, array['public.growth_distribution_jobs'], p_now),
      'indexnow', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(submitted_at)) from public.discovery_indexnow_submissions$q$, array['public.discovery_indexnow_submissions'], p_now)
    )
  ));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000046', '0101_controlroom_verification_billing_platform') on conflict do nothing;
commit;

-- ===== 0102_controlroom_learning_career_mastery =====
begin;
-- Control Room expansion: LEARNING, CAREER and MASTERY read models (user-derived => k-anonymity floor 5 on every breakdown
-- and on small scalar counts). No user id, name, answer, submission content or certificate holder is ever read into the output.
-- Course quality-gate status and stale-review detection come from the authored content in the app layer (auditCourses), not SQL.
-- Rollback: drop function if exists public.control_room_learning(timestamptz), public.control_room_career(timestamptz), public.control_room_mastery(timestamptz);

create or replace function public.control_room_learning(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'registered_versions', public.control_room_probe($q$
      select jsonb_build_object('course_versions', count(*), 'courses', count(distinct slug), 'latest_registered_at', max(registered_at)) from public.learn_course_versions
    $q$, array['public.learn_course_versions'], p_now),

    -- Enrolments per course (distinct learners). Courses with fewer than k learners are hidden, not merged.
    'enrollments_by_course', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', slug, 'n', n)), '[]'::jsonb))
      from (select slug, count(distinct user_id) as n from public.learn_enrollments group by 1) t
    $q$, array['public.learn_enrollments'], p_now),

    'enrollment_totals', public.control_room_probe($q$
      select jsonb_build_object(
        'learners', public.control_room_floor_n(count(distinct user_id)),
        'enrollments_total', public.control_room_floor_n(count(*)),
        'enrollments_30d', public.control_room_floor_n(count(*) filter (where enrolled_at >= $1 - interval '30 days')))
      from public.learn_enrollments
    $q$, array['public.learn_enrollments'], p_now),

    'lesson_completions', public.control_room_probe($q$
      select jsonb_build_object(
        'passed_total', public.control_room_floor_n(count(*) filter (where passed)),
        'passed_30d', public.control_room_floor_n(count(*) filter (where passed and first_passed_at >= $1 - interval '30 days')))
      from public.learn_lesson_progress
    $q$, array['public.learn_lesson_progress'], p_now),

    -- Pass rate is published only when at least k submitted attempts exist in the window.
    'assessments', public.control_room_probe($q$
      select jsonb_build_object(
        'windows', coalesce(jsonb_agg(jsonb_build_object('days', w.d, 'submitted', public.control_room_floor_n(x.submitted),
           'passed', public.control_room_floor_n(x.passed),
           'pass_rate_pct', case when x.submitted >= public.control_room_k_floor() then round(100.0 * x.passed / x.submitted, 1) end) order by w.d), '[]'::jsonb),
        'in_progress', (select public.control_room_floor_n(count(*)) from public.learn_assessment_attempts where status = 'open'))
      from (values (30), (90)) w(d)
      cross join lateral (
        select count(*) filter (where status = 'graded') as submitted, count(*) filter (where status = 'graded' and passed) as passed
        from public.learn_assessment_attempts where submitted_at >= $1 - make_interval(days => w.d)) x
    $q$, array['public.learn_assessment_attempts'], p_now),

    'completions_certificates', public.control_room_probe($q$
      select jsonb_build_object(
        'completions_total', public.control_room_floor_n((select count(*) from public.learn_course_completions)),
        'completions_30d', public.control_room_floor_n((select count(*) from public.learn_course_completions where completed_at >= $1 - interval '30 days')),
        'certificates_valid', public.control_room_floor_n((select count(*) from public.learn_course_certificates where status = 'valid')),
        'certificates_issued_30d', public.control_room_floor_n((select count(*) from public.learn_course_certificates where issued_at >= $1 - interval '30 days')),
        'certificates_revoked', public.control_room_floor_n((select count(*) from public.learn_course_certificates where status = 'revoked')))
    $q$, array['public.learn_course_completions', 'public.learn_course_certificates'], p_now),

    -- Abandonment: an enrolment with no completion for that course whose last activity (last_seen_at, else enrolment, else a learning session) is older than 14 days.
    'abandonment', public.control_room_probe($q$
      with e as (
        select en.user_id, en.slug,
               greatest(en.enrolled_at, coalesce(en.last_seen_at, en.enrolled_at),
                        coalesce((select max(s.last_active_at) from public.learn_learning_sessions s where s.user_id = en.user_id and s.slug = en.slug), en.enrolled_at)) as last_active
        from public.learn_enrollments en
        where not exists (select 1 from public.learn_course_completions c where c.user_id = en.user_id and c.slug = en.slug))
      select jsonb_build_object(
        'open_enrollments', public.control_room_floor_n(count(*)),
        'inactive_14d', public.control_room_floor_n(count(*) filter (where last_active < $1 - interval '14 days')))
      from e
    $q$, array['public.learn_enrollments', 'public.learn_course_completions', 'public.learn_learning_sessions'], p_now)
  ));
$$;

create or replace function public.control_room_career(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'goals_by_role', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', role_id, 'n', n)), '[]'::jsonb))
      from (select role_id, count(*) as n from public.career_goals where archived_at is null group by 1) t
    $q$, array['public.career_goals'], p_now),

    'snapshots', public.control_room_probe($q$
      select jsonb_build_object(
        'snapshots_total', public.control_room_floor_n(count(*)),
        'snapshots_30d', public.control_room_floor_n(count(*) filter (where computed_at >= $1 - interval '30 days')),
        'latest_computed_at', max(computed_at))
      from public.career_snapshots
    $q$, array['public.career_snapshots'], p_now),

    -- Readiness label of each goal's most recent snapshot.
    'readiness_labels', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select label, count(*) as n from (
              select distinct on (goal_id) goal_id, label from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            group by 1) t
    $q$, array['public.career_snapshots'], p_now),

    -- Most common gaps = the next-best-action skill of each goal's latest snapshot when the action is about closing a gap.
    'common_gaps', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', nba_skill, 'n', n)), '[]'::jsonb))
      from (select nba_skill, count(*) as n from (
              select distinct on (goal_id) goal_id, nba_kind, nba_skill from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            where nba_skill is not null and nba_kind in ('learn', 'continue', 'assess', 'build_proof', 'verify_claim', 'no_course')
            group by 1 order by n desc limit 25) t
    $q$, array['public.career_snapshots'], p_now),

    -- "no_course": the engine wanted to recommend a course for a gap and none exists. A real content-gap signal.
    'no_course', public.control_room_probe($q$
      select jsonb_build_object(
        'goals', public.control_room_floor_n(coalesce(sum(n), 0)::bigint),
        'by_skill', public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', nba_skill, 'n', n)) filter (where nba_skill is not null), '[]'::jsonb)))
      from (select nba_skill, count(*) as n from (
              select distinct on (goal_id) goal_id, nba_kind, nba_skill from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            where nba_kind = 'no_course' group by 1) t
    $q$, array['public.career_snapshots'], p_now),

    'interview_practice', public.control_room_probe($q$
      select jsonb_build_object(
        'sessions_30d', public.control_room_floor_n(count(*) filter (where created_at >= $1 - interval '30 days')),
        'sessions_total', public.control_room_floor_n(count(*)),
        'by_kind_30d', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', kind, 'n', n)) from (
            select kind, count(*) as n from public.launch_interview_sessions where created_at >= $1 - interval '30 days' group by 1) k), '[]'::jsonb)),
        'completed_30d', public.control_room_floor_n(count(*) filter (where status = 'completed' and created_at >= $1 - interval '30 days')))
      from public.launch_interview_sessions
    $q$, array['public.launch_interview_sessions'], p_now)
  ));
$$;

create or replace function public.control_room_mastery(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- Status of a submission = outcome of its latest decision; a submission without a decision row is "no decision yet".
    'submissions_by_status', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select coalesce(d.outcome, 'no_decision_yet') as label, count(*) as n
            from public.mastery_submissions s left join public.mastery_latest_decision d on d.submission_id = s.id
            group by 1) t
    $q$, array['public.mastery_submissions', 'public.mastery_latest_decision'], p_now),

    'review_queue', public.control_room_probe($q$
      select jsonb_build_object(
        'depth', public.control_room_floor_n(count(*)),
        'oldest_age_hours', case when count(*) >= public.control_room_k_floor() then round((extract(epoch from ($1 - min(queued_at))) / 3600.0)::numeric, 1) end,
        'older_than_2d', public.control_room_floor_n(count(*) filter (where queued_at < $1 - interval '2 days')),
        'older_than_7d', public.control_room_floor_n(count(*) filter (where queued_at < $1 - interval '7 days')))
      from public.mastery_review_queue
    $q$, array['public.mastery_review_queue'], p_now),

    -- Acceptance rate among decided submissions, by who decided (rubric or reviewer). Rate hidden below k decided.
    'acceptance_by_authority', public.control_room_probe($q$
      select coalesce(jsonb_agg(jsonb_build_object('label', authority, 'decided', n, 'accepted', accepted,
               'acceptance_rate_pct', round(100.0 * accepted / n, 1)) order by authority), '[]'::jsonb)
      from (select authority, count(*) as n, count(*) filter (where outcome = 'accepted') as accepted
            from public.mastery_latest_decision where outcome in ('accepted', 'needs_revision', 'rejected')
            group by 1 having count(*) >= public.control_room_k_floor()) t
    $q$, array['public.mastery_latest_decision'], p_now),

    'acceptance_hidden', public.control_room_probe($q$
      select jsonb_build_object('authorities_below_floor', count(*)) from (
        select authority from public.mastery_latest_decision where outcome in ('accepted', 'needs_revision', 'rejected')
        group by 1 having count(*) < public.control_room_k_floor()) t
    $q$, array['public.mastery_latest_decision'], p_now),

    'simulation_runs', public.control_room_probe($q$
      select jsonb_build_object(
        'started_total', public.control_room_floor_n(count(*)),
        'submitted_total', public.control_room_floor_n(count(*) filter (where submitted_at is not null)),
        'started_30d', public.control_room_floor_n(count(*) filter (where started_at >= $1 - interval '30 days')))
      from public.mastery_simulation_runs
    $q$, array['public.mastery_simulation_runs'], p_now),

    'assessment_attempts', public.control_room_probe($q$
      select jsonb_build_object(
        'attempts_30d', public.control_room_floor_n(count(*) filter (where created_at >= $1 - interval '30 days')),
        'pass_rate_30d_pct', case when count(*) filter (where created_at >= $1 - interval '30 days') >= public.control_room_k_floor()
           then round(100.0 * count(*) filter (where passed and created_at >= $1 - interval '30 days') / count(*) filter (where created_at >= $1 - interval '30 days'), 1) end)
      from public.mastery_assessment_attempts
    $q$, array['public.mastery_assessment_attempts'], p_now)
  ));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000047', '0102_controlroom_learning_career_mastery') on conflict do nothing;
commit;

-- ===== 0103_controlroom_growth_authority_discovery =====
begin;
-- Control Room expansion: GROWTH / AUTHORITY and SEARCH / DISCOVERY read models.
-- Read-only, service-role-only, per-metric probe isolation. Operator-authored decision summaries are truncated; no recipient,
-- contact, partner contact, referral code, user id or partner key is read. User-derived counts (referrals, ambassadors) use the k floor.
-- Search Console and public-API usage are NOT recorded anywhere in the database: this section reports only what exists
-- (the IndexNow submission ledger). The app layer states plainly that the rest is not connected.
-- Rollback: drop function if exists public.control_room_growth(timestamptz), public.control_room_discovery(timestamptz);

create or replace function public.control_room_growth(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'runs', public.control_room_probe($q$
      select jsonb_build_object(
        'last', (select jsonb_build_object('kind', kind, 'status', status, 'started_at', started_at, 'completed_at', completed_at, 'steps_done', steps_done)
                 from public.growth_runs order by started_at desc, id desc limit 1),
        'by_status_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
           select status, count(*) as n from public.growth_runs where started_at >= $1 - interval '30 days' group by 1) s))
    $q$, array['public.growth_runs'], p_now),

    'signals', public.control_room_probe($q$
      select jsonb_build_object(
        'ingested_7d', count(*) filter (where created_at >= $1 - interval '7 days'),
        'ingested_30d', count(*),
        'latest_at', max(created_at),
        'by_kind_30d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
           select kind, count(*) as n from public.growth_signals where created_at >= $1 - interval '30 days' group by 1) s))
      from public.growth_signals where created_at >= $1 - interval '30 days'
    $q$, array['public.growth_signals'], p_now),

    -- Top demand objects by priority with the stored score breakdown (the explanation of the score).
    'demand_top', public.control_room_probe($q$
      select jsonb_build_object(
        'active', (select count(*) from public.growth_demand_objects where status = 'active'),
        'top', (select coalesce(jsonb_agg(d order by (d ->> 'priority_score')::numeric desc nulls last), '[]'::jsonb) from (
          select jsonb_build_object('intent', left(intent, 160), 'audience', audience, 'geography', geography, 'lifecycle_stage', lifecycle_stage,
                 'related_entity_type', related_entity_type, 'priority_score', priority_score, 'score_breakdown', score_breakdown,
                 'scored_at', scored_at, 'last_observed_at', last_observed_at) as d
          from public.growth_demand_objects where status = 'active'
          order by priority_score desc nulls last, id limit 10) x))
    $q$, array['public.growth_demand_objects'], p_now),

    'decisions_recent', public.control_room_probe($q$
      select jsonb_build_object(
        'total_30d', (select count(*) from public.growth_decisions where decided_at >= $1 - interval '30 days'),
        'recent', (select coalesce(jsonb_agg(d), '[]'::jsonb) from (
          select jsonb_build_object('kind', kind, 'subject_type', subject_type, 'summary', left(summary, 200), 'outcome', left(coalesce(outcome::text, ''), 120),
                 'no_evidence_reason', left(coalesce(no_evidence_reason::text, ''), 120), 'decided_at', decided_at) as d
          from public.growth_decisions order by decided_at desc, id desc limit 10) x))
    $q$, array['public.growth_decisions'], p_now),

    'newsroom', public.control_room_probe($q$
      select jsonb_build_object(
        'editions_30d', count(*),
        'no_news_30d', count(*) filter (where no_news),
        'last_edition_date', max(edition_date),
        'last_compiled_at', max(compiled_at),
        'compile_runs_by_status_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
           select status, count(*) as n from public.authority_compile_runs where started_at >= $1 - interval '30 days' group by 1) s))
      from public.today_editions where compiled_at >= $1 - interval '30 days'
    $q$, array['public.today_editions', 'public.authority_compile_runs'], p_now),

    'distribution', public.control_room_probe($q$
      select jsonb_build_object(
        'by_state', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_distribution_jobs group by 1) s),
        'dead_letter', count(*) filter (where status = 'dead_letter'),
        'indeterminate', count(*) filter (where status = 'indeterminate'),
        'oldest_pending_created_at', min(created_at) filter (where status in ('queued', 'scheduled', 'retry_wait', 'claimed')),
        'oldest_dead_letter_at', min(dead_lettered_at) filter (where status = 'dead_letter'))
      from public.growth_distribution_jobs
    $q$, array['public.growth_distribution_jobs'], p_now),

    -- Referral activation funnel. Attribution status by count; funnel events in the last 30 days by kind. Both user-derived => k floor.
    'referral_funnel', public.control_room_probe($q$
      select jsonb_build_object(
        'attributions_by_status', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
           select status, count(*) as n from public.referral_attributions group by 1) s), '[]'::jsonb)),
        'events_30d_by_kind', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', kind, 'n', n)) from (
           select kind, count(*) as n from public.referral_funnel_events where occurred_at >= $1 - interval '30 days' group by 1) s), '[]'::jsonb)))
    $q$, array['public.referral_attributions', 'public.referral_funnel_events'], p_now),

    'ambassadors', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', status, 'n', n)), '[]'::jsonb))
      from (select status, count(*) as n from public.ambassadors group by 1) t
    $q$, array['public.ambassadors'], p_now),

    -- Partners are organisations, not users: no floor.
    'partners', public.control_room_probe($q$
      select jsonb_build_object('by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_partners group by 1) s),
                                'outreach_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_outreach group by 1) o))
    $q$, array['public.growth_partners', 'public.growth_outreach'], p_now),

    'widgets', public.control_room_probe($q$
      select jsonb_build_object(
        'loads_7d', coalesce(sum(loads) filter (where day >= ($1 - interval '7 days')::date), 0),
        'loads_30d', coalesce(sum(loads), 0),
        'latest_day', max(day),
        'by_widget_30d', (select coalesce(jsonb_object_agg(widget, n), '{}'::jsonb) from (
           select widget, sum(loads) as n from public.widget_daily_counts where day >= ($1 - interval '30 days')::date group by 1) s))
      from public.widget_daily_counts where day >= ($1 - interval '30 days')::date
    $q$, array['public.widget_daily_counts'], p_now),

    -- Running experiments with the latest recorded analysis. No analysis row => the UI says "no analysis recorded", never "clear".
    'experiments', public.control_room_probe($q$
      select jsonb_build_object(
        'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_experiments group by 1) s),
        'running', (select coalesce(jsonb_agg(r order by r ->> 'started_at'), '[]'::jsonb) from (
          select jsonb_build_object('exp_key', e.exp_key, 'surface', e.surface, 'started_at', e.started_at,
                 'guardrails_defined', case when jsonb_typeof(e.guardrails) = 'array' then jsonb_array_length(e.guardrails) else 0 end,
                 'latest_analysis', (select jsonb_build_object('taken_at', a.taken_at, 'recommendation', a.recommendation, 'blocking', a.blocking,
                                            'is_interim', a.is_interim, 'reason_codes', a.reason_codes)
                                     from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc, a.id desc limit 1)) as r
          from public.growth_experiments e where e.status = 'running' order by e.started_at limit 20) x))
    $q$, array['public.growth_experiments', 'public.experiment_analyses'], p_now)
  ));
$$;

create or replace function public.control_room_discovery(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- IndexNow ledger: one row per URL (the latest submitted content hash), so counts are URLs, not submissions.
    'indexnow', public.control_room_probe($q$
      select jsonb_build_object(
        'urls_in_ledger', count(*),
        'submitted_24h', count(*) filter (where submitted_at >= $1 - interval '24 hours'),
        'submitted_7d', count(*) filter (where submitted_at >= $1 - interval '7 days'),
        'last_submitted_at', max(submitted_at))
      from public.discovery_indexnow_submissions
    $q$, array['public.discovery_indexnow_submissions'], p_now)
  ));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000048', '0103_controlroom_growth_authority_discovery') on conflict do nothing;
commit;

-- ===== 0104_controlroom_indexes =====
begin;
-- Control Room expansion: indexes for the windowed / latest-row queries in 0100-0103 so none is an unbounded scan.
-- Each index is created only when its table exists (some workstream tables may be unapplied on a given database).
-- Rollback: drop index if exists public.cr_collected_posts_first_seen, public.cr_collected_posts_processed, public.cr_snapshots_fetched,
--   public.cr_error_events_at, public.cr_change_events_detected, public.cr_career_snapshots_goal_latest, public.cr_learn_sessions_user_slug,
--   public.cr_learn_attempts_submitted, public.cr_payments_created, public.cr_growth_runs_started, public.cr_growth_decisions_decided,
--   public.cr_growth_signals_created, public.cr_distribution_status, public.cr_mastery_eval_decision, public.cr_experiment_analyses_latest;
do $$
declare
  spec text[];
  specs text[][] := array[
    ['public.collected_posts',               'cr_collected_posts_first_seen',       '(first_seen desc)'],
    ['public.collected_posts',               'cr_collected_posts_processed',        '(processed_at desc) where processed_at is not null'],
    ['public.opportunity_source_snapshots',  'cr_snapshots_fetched',                '(fetched_at desc)'],
    ['public.error_events',                  'cr_error_events_at',                  '(at desc)'],
    ['public.opportunity_change_events',     'cr_change_events_detected',           '(detected_at desc, materiality)'],
    ['public.career_snapshots',              'cr_career_snapshots_goal_latest',     '(goal_id, computed_at desc, id desc)'],
    ['public.learn_learning_sessions',       'cr_learn_sessions_user_slug',         '(user_id, slug, last_active_at desc)'],
    ['public.learn_assessment_attempts',     'cr_learn_attempts_submitted',         '(submitted_at desc) where submitted_at is not null'],
    ['public.payments',                      'cr_payments_created',                 '(created_at desc)'],
    ['public.growth_runs',                   'cr_growth_runs_started',              '(started_at desc)'],
    ['public.growth_decisions',              'cr_growth_decisions_decided',         '(decided_at desc)'],
    ['public.growth_signals',                'cr_growth_signals_created',           '(created_at desc)'],
    ['public.growth_distribution_jobs',      'cr_distribution_status',              '(status, created_at)'],
    ['public.mastery_evaluations',           'cr_mastery_eval_decision',            '(submission_id, created_at desc, id desc) where evaluator_type = ''decision'''],
    ['public.experiment_analyses',           'cr_experiment_analyses_latest',       '(experiment_id, taken_at desc, id desc)']
  ];
  i int;
begin
  for i in 1 .. array_length(specs, 1) loop
    if to_regclass(specs[i][1]) is not null then
      execute format('create index if not exists %I on %s %s', specs[i][2], specs[i][1], specs[i][3]);
    end if;
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000049', '0104_controlroom_indexes') on conflict do nothing;
commit;

