-- Read-only consented telemetry, not verified user identity or causal impact.
-- Set begins from the actual production smoke timestamp. As a safety default,
-- NULL yields no cohort. Replace now() only for historical replay or fixtures.
with config(begins, as_of) as (
  values (null::timestamptz, now())
), pilot as (
  select e.id,e.at,e.name,e.session_id,c.begins,c.as_of,
         c.begins + interval '14 days' as ends
  from public.analytics_events e cross join config c
  where c.begins is not null and e.kind='event' and e.session_id is not null
    and e.name in ('scholarship_save_signup_start','scholarship_save_signup_complete')
    and e.at >= c.begins and e.at <= c.as_of
    and e.at < c.begins + interval '14 days 30 minutes'
), qualifying_starts as (
  select * from pilot
  where name='scholarship_save_signup_start' and at < ends
    and at + interval '30 minutes' <= as_of
), matches as (
  select distinct S.session_id,S.id from pilot C
  join lateral (
    select P.id,P.at,P.session_id from pilot P
    where P.session_id=C.session_id and P.name='scholarship_save_signup_start'
      and (P.at,P.id)<(C.at,C.id)
    order by P.at desc,P.id desc limit 1
  ) S on C.at < S.at + interval '30 minutes'
  join qualifying_starts Q on Q.id=S.id
  where C.name='scholarship_save_signup_complete'
), totals as (
  select count(*) as observed_start_events,
    count(distinct session_id) as observed_start_sessions
  from qualifying_starts
)
select observed_start_events, observed_start_sessions,
       (select count(distinct session_id) from matches) as completed_sessions,
       round(100.0 * (select count(distinct session_id) from matches)
             / nullif(observed_start_sessions,0), 2) as completion_pct,
       observed_start_sessions >= 50 as directional_sample_threshold_met
from totals;
