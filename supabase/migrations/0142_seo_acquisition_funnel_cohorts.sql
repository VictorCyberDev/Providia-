begin;

drop view if exists public.seo_acquisition_funnel;

create view public.seo_acquisition_funnel as
with session_rows as (
  select
    e.session_id,
    min(e.at)::date as report_date,
    (array_agg(e.path order by e.at))[1] as landing,
    case
      when bool_or(coalesce(e.referrer,'') ~ '(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)') then 'organic_search'
      when max(e.utm_source) is not null then max(e.utm_source)
      when max(e.referrer) is not null then 'referral'
      else 'unknown'
    end as source,
    bool_or(e.name='organic_landing') as organic_landing,
    bool_or(e.name='opportunity_view' or (e.kind='view' and e.path like '/opportunities/%')) as opportunity_view,
    bool_or(e.name in ('save_intent','save_scholarship')) as save_intent,
    bool_or(e.name='eligibility_check_intent') as eligibility_intent,
    bool_or(e.name='eligibility_check') as eligibility_check
  from public.analytics_events e
  where e.session_id is not null
  group by e.session_id
),
session_summary as (
  select
    report_date,
    source,
    landing,
    count(distinct session_id) as landing_sessions,
    count(distinct session_id) filter (where source='organic_search') as organic_landing_sessions,
    count(distinct session_id) filter (where opportunity_view) as opportunity_view_sessions,
    count(distinct session_id) filter (where save_intent) as save_intent_sessions,
    count(distinct session_id) filter (where eligibility_intent) as eligibility_intent_sessions,
    count(distinct session_id) filter (where eligibility_check) as eligibility_check_sessions
  from session_rows
  group by report_date, source, landing
),
signup_rows as (
  select
    sa.user_id,
    coalesce(sa.first_at,sa.created_at)::date as report_date,
    case
      when coalesce(sa.first_referrer_host,'') ~ '(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)'
        or coalesce(sa.first_source,'') ~ '^(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)$'
        then 'organic_search'
      when sa.first_source is not null then sa.first_source
      when sa.first_referrer_host is not null then 'referral'
      else 'unknown'
    end as source,
    coalesce(sa.first_landing,'/') as landing,
    sa.first_session_id,
    sa.signup_session_id
  from public.signup_attribution sa
),
signup_summary as (
  select
    sr.report_date,
    sr.source,
    sr.landing,
    count(distinct sr.user_id) as attributed_signups,
    count(distinct sr.user_id) filter (where exists (
      select 1 from public.analytics_events e
      where e.session_id in (sr.first_session_id,sr.signup_session_id)
        and e.name='eligibility_check'
    )) as users_with_eligibility_check,
    count(distinct sr.user_id) filter (where exists (
      select 1 from public.analytics_events e
      where e.session_id in (sr.first_session_id,sr.signup_session_id)
        and e.name='eligibility_check_intent'
    )) as users_with_eligibility_intent,
    count(distinct sr.user_id) filter (where exists (
      select 1 from public.analytics_events e
      where e.session_id in (sr.first_session_id,sr.signup_session_id)
        and e.name in ('save_intent','save_scholarship')
    )) as users_with_save_action,
    count(distinct sr.user_id) filter (where exists (
      select 1 from public.plus_surface_events p
      where p.user_id=sr.user_id and p.event='payment_verified'
    )) as paid_users
  from signup_rows sr
  group by sr.report_date,sr.source,sr.landing
)
select
  coalesce(ss.report_date,su.report_date) as report_date,
  coalesce(ss.source,su.source) as source,
  coalesce(ss.landing,su.landing) as landing_page,
  coalesce(ss.landing_sessions,0) as landing_sessions,
  coalesce(ss.organic_landing_sessions,0) as organic_landing_sessions,
  coalesce(ss.opportunity_view_sessions,0) as opportunity_view_sessions,
  coalesce(ss.save_intent_sessions,0) as save_intent_sessions,
  coalesce(ss.eligibility_intent_sessions,0) as eligibility_intent_sessions,
  coalesce(ss.eligibility_check_sessions,0) as eligibility_check_sessions,
  coalesce(su.attributed_signups,0) as attributed_signups,
  coalesce(su.users_with_save_action,0) as attributed_users_with_save_action,
  coalesce(su.users_with_eligibility_intent,0) as attributed_users_with_eligibility_intent,
  coalesce(su.users_with_eligibility_check,0) as attributed_users_with_eligibility_check,
  coalesce(su.paid_users,0) as attributed_paid_users
from session_summary ss
full join signup_summary su
  on su.report_date=ss.report_date and su.source=ss.source and su.landing=ss.landing;

revoke all on public.seo_acquisition_funnel from anon, authenticated;
grant select on public.seo_acquisition_funnel to service_role;

commit;