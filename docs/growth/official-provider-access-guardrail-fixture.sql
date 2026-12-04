with scenarios(scenario,as_of,nview,nclick,status,viewed,clicked) as (values ('ready','2026-11-15 00:30+00',50,5,'ready',50,5),
('not_ready','2026-11-15 00:29:59+00',50,5,'not_ready',null,null),
('small_base','2026-11-15 00:30+00',49,5,'suppressed',null,null),
('rare_click','2026-11-15 00:30+00',50,4,'suppressed',null,null),
('rare_nonclick','2026-11-15 00:30+00',50,46,'suppressed',null,null),
('all_click','2026-11-15 00:30+00',50,50,'suppressed',null,null),
('no_launch','2026-11-15 00:30+00',50,5,'not_ready',null,null),
('no_paths','2026-11-15 00:30+00',50,5,'not_ready',null,null)) select s.scenario, r.readout_status=s.status AND r.observed_view_sessions IS NOT DISTINCT FROM s.viewed AND r.tracked_official_click_sessions IS NOT DISTINCT FROM s.clicked AND r.same_path_click_pct IS NOT DISTINCT FROM case when s.status='ready' then 10.00::numeric else null end as matched_expected from scenarios s cross join lateral (-- One private, fixed-cohort guardrail; no identities, dimensions or exports.
-- Set launch to verified consent-gated pilot rollout UTC. NULL fails closed.
-- Run only after the entire 14-day cohort and 30-minute grace have elapsed.
with config(launch, as_of, eligible_paths) as (values (case when s.scenario='no_launch' then null else '2026-11-01T00:00:00Z'::timestamptz end, s.as_of::timestamptz, case when s.scenario='no_paths' then array[]::text[] else array['/opportunities/example','/opportunities/wrong'] end)),
fake_events(id,at,kind,name,path,session_id) as (
  select n, '2026-11-01T00:00:00Z'::timestamptz, 'view', null, '/opportunities/example', n::text from generate_series(1,s.nview) n
  union all select n+100, '2026-11-01T00:01:00Z'::timestamptz, 'event', 'scholarship_official_click', '/opportunities/example', n::text from generate_series(1,s.nclick) n
  union all values
    (201,'2026-11-01T00:00:00Z'::timestamptz,'view',null,'/opportunities/example','1'),
    (202,'2026-11-01T00:00:00Z'::timestamptz,'view',null,'/opportunities/example',''),
    (203,'2026-11-01T00:00:00Z'::timestamptz,'view',null,'/opportunities/example/more','other'),
    (204,'2026-11-01T00:02:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example','1'),
    (205,'2026-11-01T00:01:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/wrong','50'),
    (206,'2026-11-01T00:30:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example','50'),
    (207,'2026-11-01T00:00:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example',''),
    (208,'2026-11-15T00:00:00Z'::timestamptz,'view',null,'/opportunities/example','late'),
    (209,'2026-11-15T00:01:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example','late'),
    (0,'2026-11-01T00:00:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example','50'),
    (211,'2026-11-01T00:00:00Z'::timestamptz,'view',null,'/opportunities/unselected','unselected'),
    (210,'2026-11-01T00:01:00Z'::timestamptz,'event','scholarship_official_click','/opportunities/example','orphan')
),
complete_window as (
  select launch, launch + interval '336 hours' as ends, eligible_paths
  from config where as_of >= launch + interval '336 hours 30 minutes'
    and cardinality(eligible_paths) > 0
),
rows as materialized (
  select a.id,a.at,a.kind,a.name,a.path,a.session_id,w.ends
  from fake_events a cross join complete_window w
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
from totals) r order by s.scenario;
