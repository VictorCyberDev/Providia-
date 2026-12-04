-- Prospective guest scholarship next-action readout. Read only, one row.
-- Replace NULLs only after the exact consent-gated deployment and smoke.
-- UTC epoch seconds (integers); both ends exclude mixed/unverified deployment time.
with config(start_s, end_s) as (values (cast(null as bigint), cast(null as bigint))),
-- Keep this positive allowlist to approved, exact, non-personal public programme paths.
routes(path) as (values (cast(null as text))),
eligible as (
  select e.session_id, e.path, e.kind, e.name,
         extract(epoch from e.at) as ts
  from public.analytics_events e
  join (select distinct path from routes where path is not null) r on r.path=e.path
  cross join config c
  where c.start_s is not null and c.end_s >= c.start_s + 1800
    and e.session_id is not null
    and e.at >= to_timestamp(c.start_s) and e.at < to_timestamp(c.end_s)
    and (e.kind='view' or
         (e.kind='event' and e.name in ('scholarship_signup_intent','scholarship_official_click')))
),
view_times as (
  select session_id, path, min(ts) as first_ts
  from eligible
  where kind='view'
  group by session_id, path
),
ranked as (
  select *, rank() over (partition by session_id order by first_ts) as landing_rank,
         count(*) over (partition by session_id, first_ts) as timestamp_paths
  from view_times
),
first_landings as (
  select r.session_id, r.path, r.first_ts
  from ranked r cross join config c
  where r.landing_rank=1 and r.timestamp_paths=1 and r.first_ts <= c.end_s - 1800
),
with_actions as (
  select f.session_id,
         min(case when e.name='scholarship_signup_intent' then e.ts end) as signup_ts,
         min(case when e.name='scholarship_official_click' then e.ts end) as provider_ts
  from first_landings f
  left join eligible e
    on e.session_id=f.session_id and e.path=f.path and e.kind='event'
   and e.ts>f.first_ts and e.ts<f.first_ts+1800
  group by f.session_id
),
totals as (
  select count(*) as landings,
     count(case when signup_ts is not null and (provider_ts is null or signup_ts<provider_ts) then 1 end) as signup_first,
     count(case when provider_ts is not null and (signup_ts is null or provider_ts<signup_ts) then 1 end) as provider_first,
     count(case when signup_ts is not null and signup_ts=provider_ts then 1 end) as simultaneous,
     count(case when signup_ts is null and provider_ts is null then 1 end) as none_observed
  from with_actions
),
quality as (
  select t.*, case
      when c.start_s is null or c.end_s is null or c.end_s < c.start_s+1800
           or not exists (select 1 from routes where path is not null) then 'NO_VERIFIED_WINDOW'
      when landings < 50 or signup_first between 1 and 4 or provider_first between 1 and 4
           or simultaneous between 1 and 4 or none_observed between 1 and 4 then 'NOT_REPORTABLE'
      else 'DIRECTIONAL_ONLY'
    end as status
  from totals t cross join config c
)
select status,
    case when status='DIRECTIONAL_ONLY' then landings end as observed_tab_sessions,
    case when status='DIRECTIONAL_ONLY' then signup_first end as signup_link_first,
    case when status='DIRECTIONAL_ONLY' then provider_first end as provider_link_first,
    case when status='DIRECTIONAL_ONLY' then simultaneous end as simultaneous_first,
    case when status='DIRECTIONAL_ONLY' then none_observed end as no_tracked_action
from quality;
