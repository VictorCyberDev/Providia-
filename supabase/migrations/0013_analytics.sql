-- First-party, cookieless analytics. No cookies or device storage; the visitor id is a hash of
-- (daily rotating salt, IP, browser) made on the server, so it can't follow anyone across days.
create table if not exists public.analytics_events (
  id bigserial primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('view', 'time', 'event')),
  visitor text not null,          -- daily hash, not a person
  path text not null,
  name text,                      -- feature event name (kind = 'event')
  ms int,                         -- time on page (kind = 'time')
  referrer text,                  -- referring domain on the first view of a visit
  utm_source text,
  utm_medium text,
  utm_campaign text,
  country text,
  device text,                    -- mobile | tablet | desktop
  browser text,
  signed_in boolean not null default false,
  plus boolean not null default false,
  standalone boolean not null default false  -- opened as an installed app
);
create index if not exists analytics_events_at on public.analytics_events (at);
create index if not exists analytics_events_kind_at on public.analytics_events (kind, at);
alter table public.analytics_events enable row level security;
-- No policies: written and read only by the server.

-- One call returns everything the Insights page shows for the last p_days days. Server only.
create or replace function public.analytics_report(p_days int default 30) returns json
language sql security definer set search_path = public as $$
  with e as (select * from analytics_events where at > now() - make_interval(days => least(greatest(p_days, 1), 400))),
  v as (select * from e where kind = 'view'),
  visits as (
    select visitor, date_trunc('day', at)::date d, count(*) views, min(referrer) referrer, min(utm_source) utm_source,
           min(country) country, min(device) device, bool_or(signed_in) signed_in
    from v group by 1, 2
  ),
  t as (select visitor, date_trunc('day', at)::date d, path, sum(ms) ms from e where kind = 'time' group by 1, 2, 3),
  tv as (select visitor, d, sum(ms) ms from t group by 1, 2)
  select json_build_object(
    'visitors', (select count(*) from visits),
    'views', (select count(*) from v),
    'avgVisitMs', (select coalesce(round(avg(ms)), 0) from tv),
    'bounceRate', (select coalesce(round(100.0 * count(*) filter (where views = 1) / nullif(count(*), 0)), 0) from visits),
    'signedInShare', (select coalesce(round(100.0 * count(*) filter (where signed_in) / nullif(count(*), 0)), 0) from visits),
    'installedShare', (select coalesce(round(100.0 * count(*) filter (where standalone) / nullif(count(*), 0)), 0) from v),
    'daily', (select coalesce(json_agg(x order by x.d), '[]') from (select d, count(*) visitors, sum(views) views from visits group by d) x),
    'pages', (select coalesce(json_agg(x), '[]') from (
        select v.path, count(*) views, count(distinct v.visitor) visitors, (select round(avg(ms)) from t where t.path = v.path) avg_ms
        from v group by v.path order by count(*) desc limit 20) x),
    'referrers', (select coalesce(json_agg(x), '[]') from (select coalesce(referrer, 'Direct / app') label, count(*) n from visits group by 1 order by 2 desc limit 12) x),
    'campaigns', (select coalesce(json_agg(x), '[]') from (select coalesce(utm_source, '–') || coalesce(' / ' || min(utm_campaign), '') label, count(distinct visitor) n from v where utm_source is not null group by utm_source order by 2 desc limit 12) x),
    'countries', (select coalesce(json_agg(x), '[]') from (select coalesce(country, '??') label, count(*) n from visits group by 1 order by 2 desc limit 12) x),
    'devices', (select coalesce(json_agg(x), '[]') from (select coalesce(device, 'unknown') label, count(*) n from visits group by 1 order by 2 desc) x),
    'browsers', (select coalesce(json_agg(x), '[]') from (select coalesce(browser, 'other') label, count(*) n from v group by 1 order by 2 desc limit 8) x),
    'hours', (select coalesce(json_agg(x order by x.h), '[]') from (select extract(hour from at at time zone 'Africa/Lagos')::int h, count(*) n from v group by 1) x),
    'events', (select coalesce(json_agg(x), '[]') from (select name label, count(*) n, count(distinct visitor) visitors from e where kind = 'event' group by name order by 2 desc limit 30) x)
  );
$$;
revoke all on function public.analytics_report(int) from public, anon, authenticated;
