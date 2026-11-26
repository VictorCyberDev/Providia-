-- Providia 3.0: read-only 7/30/90-day client telemetry quality baseline.
-- Safe to run on production; zero identity exports or document bodies.
-- These are EVENT/SESSION indicators, NOT verified user conversions.
-- Do NOT divide signup event rows by onboarding rows: different identity semantics.
with windows(days) as (values (7), (30), (90)),
events as (
  select w.days, a.kind, a.name, a.session_id,
         a.at from windows w
  join public.analytics_events a on a.at >= now() - make_interval(days => w.days)
),
rollup as (
 select days,
   count(*) filter (where kind='view') as view_events,
   count(distinct nullif(session_id,'')) filter (where kind='view') as view_sessions,
   count(*) filter (where kind='event' and name in ('signup_email','signup_google')) as signup_client_events,
   count(distinct nullif(session_id,'')) filter (where kind='event' and name in ('signup_email','signup_google')) as signup_client_sessions,
   count(*) filter (where kind='event' and name='onboarding_done') as onboarding_client_events,
   count(distinct nullif(session_id,'')) filter (where kind='event' and name='onboarding_done') as onboarding_client_sessions,
   count(*) filter (where kind='event' and name='start_application') as application_start_events,
   count(distinct nullif(session_id,'')) filter (where kind='event' and name='start_application') as application_start_sessions,
   count(*) filter (where kind='event' and name='scholarship_official_click') as provider_click_events,
   count(*) filter (where kind='event' and name='scholarship_signup_intent') as signup_intent_events
 from events group by days
)
select * from rollup order by days;
