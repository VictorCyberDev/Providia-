-- M1 — Reliability, Security & Analytics Contracts
--
-- 1. Add a browser-session identifier for accurate, privacy-light session funnels.
--    The client keeps this id in sessionStorage only; it is not a durable person id.
-- 2. Preserve the existing daily visitor hash for historical traffic continuity.
-- 3. Remove public/client execution of the legacy account_method SECURITY DEFINER RPC.

alter table public.analytics_events
  add column if not exists session_id text;

comment on column public.analytics_events.session_id is
  'Random browser-session id supplied by the first-party client; sessionStorage only, not a persistent person identifier.';

create index if not exists analytics_events_session_at
  on public.analytics_events (session_id, at)
  where session_id is not null;

create or replace function public.analytics_report(p_days int default 30) returns json
language sql security definer set search_path = public as $$
  with e as (
    select *
    from analytics_events
    where at > now() - make_interval(days => least(greatest(p_days, 1), 400))
  ),
  v as (select * from e where kind = 'view'),
  visits as (
    select visitor, date_trunc('day', at)::date d, count(*) views,
           min(referrer) referrer, min(utm_source) utm_source,
           min(country) country, min(device) device, bool_or(signed_in) signed_in
    from v
    group by 1, 2
  ),
  sesh as (
    select session_id, min(at) first_at, count(*) views,
           min(referrer) referrer, min(utm_source) utm_source,
           min(country) country, min(device) device,
           bool_or(signed_in) signed_in, bool_or(standalone) standalone
    from v
    where session_id is not null
    group by session_id
  ),
  t as (
    select visitor, date_trunc('day', at)::date d, path, sum(ms) ms
    from e where kind = 'time'
    group by 1, 2, 3
  ),
  tv as (select visitor, d, sum(ms) ms from t group by 1, 2),
  st as (
    select session_id, sum(ms) ms
    from e
    where kind = 'time' and session_id is not null
    group by session_id
  ),
  daily_visits as (
    select d, count(*) visitors, sum(views) views
    from visits
    group by d
  ),
  daily_sessions as (
    select date_trunc('day', first_at)::date d, count(*) sessions
    from sesh
    group by 1
  )
  select json_build_object(
    -- Legacy continuity: visitor is a daily hash, so this is visitor-days over multi-day ranges.
    'visitors', (select count(*) from visits),
    'visitorDays', (select count(*) from visits),
    'views', (select count(*) from v),
    'avgVisitMs', (select coalesce(round(avg(ms)), 0) from tv),
    'bounceRate', (select coalesce(round(100.0 * count(*) filter (where views = 1) / nullif(count(*), 0)), 0) from visits),
    'signedInShare', (select coalesce(round(100.0 * count(*) filter (where signed_in) / nullif(count(*), 0)), 0) from visits),
    'installedShare', (select coalesce(round(100.0 * count(*) filter (where standalone) / nullif(count(*), 0)), 0) from v),

    -- M1 session contract. These fields only use rows that carry a session id, so
    -- historical pre-M1 traffic never gets silently mixed into session conversion.
    'sessions', (select count(*) from sesh),
    'sessionStart', (select min(first_at) from sesh),
    'sessionCoveragePct', (
      select coalesce(round(100.0 * count(*) filter (where session_id is not null) / nullif(count(*), 0)), 0)
      from v
    ),
    'avgSessionMs', (select coalesce(round(avg(ms)), 0) from st),
    'sessionBounceRate', (
      select coalesce(round(100.0 * count(*) filter (where views = 1) / nullif(count(*), 0)), 0)
      from sesh
    ),
    'signedInSessionShare', (
      select coalesce(round(100.0 * count(*) filter (where signed_in) / nullif(count(*), 0)), 0)
      from sesh
    ),
    'installedSessionShare', (
      select coalesce(round(100.0 * count(*) filter (where standalone) / nullif(count(*), 0)), 0)
      from sesh
    ),

    'daily', (
      select coalesce(json_agg(json_build_object(
        'd', dv.d,
        'visitors', dv.visitors,
        'views', dv.views,
        'sessions', coalesce(ds.sessions, 0)
      ) order by dv.d), '[]'::json)
      from daily_visits dv
      left join daily_sessions ds on ds.d = dv.d
    ),
    'pages', (select coalesce(json_agg(x), '[]') from (
      select v.path, count(*) views, count(distinct v.visitor) visitors,
             count(distinct v.session_id) filter (where v.session_id is not null) sessions,
             (select round(avg(ms)) from t where t.path = v.path) avg_ms
      from v group by v.path order by count(*) desc limit 20
    ) x),
    'referrers', (select coalesce(json_agg(x), '[]') from (
      select coalesce(referrer, 'Direct / app') label, count(*) n
      from visits group by 1 order by 2 desc limit 12
    ) x),
    'campaigns', (select coalesce(json_agg(x), '[]') from (
      select coalesce(utm_source, '–') || coalesce(' / ' || min(utm_campaign), '') label,
             count(distinct visitor) n
      from v where utm_source is not null
      group by utm_source order by 2 desc limit 12
    ) x),
    'countries', (select coalesce(json_agg(x), '[]') from (
      select coalesce(country, '??') label, count(*) n
      from visits group by 1 order by 2 desc limit 12
    ) x),
    'devices', (select coalesce(json_agg(x), '[]') from (
      select coalesce(device, 'unknown') label, count(*) n
      from visits group by 1 order by 2 desc
    ) x),
    'browsers', (select coalesce(json_agg(x), '[]') from (
      select coalesce(browser, 'other') label, count(*) n
      from v group by 1 order by 2 desc limit 8
    ) x),
    'hours', (select coalesce(json_agg(x order by x.h), '[]') from (
      select extract(hour from at at time zone 'Africa/Lagos')::int h, count(*) n
      from v group by 1
    ) x),
    'events', (select coalesce(json_agg(x), '[]') from (
      select name label, count(*) n, count(distinct visitor) visitors,
             count(distinct session_id) filter (where session_id is not null) sessions
      from e where kind = 'event'
      group by name order by 2 desc limit 30
    ) x)
  );
$$;

revoke all on function public.analytics_report(int) from public, anon, authenticated;
grant execute on function public.analytics_report(int) to service_role;

-- Legacy helper reveals whether an arbitrary email exists in auth.users and which
-- provider it uses. No current application code depends on client execution.
revoke all on function public.account_method(text) from public, anon, authenticated;
grant execute on function public.account_method(text) to service_role;
