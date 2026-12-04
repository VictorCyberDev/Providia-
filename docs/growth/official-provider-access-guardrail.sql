-- One private, fixed-cohort guardrail; no identities, dimensions or exports.
-- Set launch to verified consent-gated rollout UTC, and fix eligible canonical paths before launch.
-- Empty paths or NULL launch fail closed; never run adjacent windows or variant path lists.
-- Run only after the entire 14-day cohort and 30-minute grace have elapsed.
with config(launch, as_of, eligible_paths) as (values (null::timestamptz, now(), array[]::text[])),
complete_window as (
  select launch, launch + interval '336 hours' as ends, eligible_paths
  from config where as_of >= launch + interval '336 hours 30 minutes'
    and cardinality(eligible_paths) > 0
),
rows as materialized (
  select a.id,a.at,a.kind,a.name,a.path,a.session_id,w.ends
  from public.analytics_events a cross join complete_window w
  where a.at >= w.launch and a.at < w.ends + interval '30 minutes'
    and nullif(a.session_id, '') is not null
    and a.path = any(w.eligible_paths)
    and a.path ~ '^/opportunities/[a-z0-9]+(-[a-z0-9]+)*$'
    and (a.kind='view' or (a.kind='event' and a.name='scholarship_official_click'))
),
matched as (
  select distinct v.session_id
  from rows v
  where v.kind='view' and v.at < v.ends and exists (
    select 1 from rows c
    where c.kind='event' and (c.at,c.id) > (v.at,v.id)
      and c.at < v.at + interval '30 minutes'
      and c.session_id=v.session_id and c.path=v.path
  )
),
totals as (
  select (select count(distinct session_id) from rows where kind='view' and at < ends) as viewed,
         (select count(*) from matched) as clicked
)
select case
   when not exists (select 1 from complete_window) then 'not_ready'
   when viewed < 50 or clicked < 5 or viewed-clicked < 5 then 'suppressed'
   else 'ready'
 end as readout_status,
 case when viewed >= 50 and clicked >= 5 and viewed-clicked >= 5 then viewed end as observed_view_sessions,
 case when viewed >= 50 and clicked >= 5 and viewed-clicked >= 5 then clicked end as tracked_official_click_sessions,
 case when viewed >= 50 and clicked >= 5 and viewed-clicked >= 5
   then round(100.0*clicked/nullif(viewed,0),2) end as same_path_click_pct
from totals;
