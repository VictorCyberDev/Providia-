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
