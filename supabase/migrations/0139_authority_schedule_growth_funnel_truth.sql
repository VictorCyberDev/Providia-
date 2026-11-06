-- 0139: production distribution schedule drift repair and strictly aggregate growth telemetry.
-- This read model neither backfills missing attribution nor links anonymous analytics to a person.
-- It uses existing consent-respecting state and event tables and reports unmeasurable retention honestly.
-- The existing Authority worker remains the only distributor and honors verified email opt-outs.
do $schedule$
begin
  if not exists (select 1 from cron.job where jobname = 'authority-distribute') then
    perform cron.schedule('authority-distribute', '*/15 * * * *', 'select private.call_collector(''authority/distribute'')');
  end if;
end $schedule$;

create or replace function public.growth_funnel_truth_snapshot()
returns jsonb
language sql
stable
security invoker
set search_path = public, pg_temp
as $snapshot$
select jsonb_build_object(
  'measured_at', now(),
  'registrations', (
    select jsonb_build_object(
      'total', count(*),
      'new_24h', count(*) filter (where created_at >= now() - interval '24 hours'),
      'new_7d', count(*) filter (where created_at >= now() - interval '7 days')
    ) from public.profiles
  ),
  'user_state_activation_snapshot', (
    select jsonb_build_object(
      'state_accounts', count(*),
      'onboarded', count(*) filter (where state#>>'{profile,onboarded}' = 'true'),
      'with_saved_opportunities', count(*) filter (where jsonb_typeof(state->'saved')='array' and jsonb_array_length(state->'saved')>0),
      'with_application_records', count(*) filter (where jsonb_typeof(state->'applications')='array' and jsonb_array_length(state->'applications')>0),
      'with_vault_items', count(*) filter (where jsonb_typeof(state->'vault')='array' and jsonb_array_length(state->'vault')>0),
      'updated_last_7d_proxy_only', count(*) filter (where updated_at >= now() - interval '7 days'),
      'exact_d1_return_rate', null,
      'exact_d7_return_rate', null,
      'retention_note', 'User-state last update is a proxy, not a verified session return. Anonymous analytics cannot prove user-level D1/D7.'
    ) from public.user_state
  ),
  'signup_attribution', (
    select jsonb_build_object(
      'attributed_accounts', count(*),
      'first_source_known', count(*) filter (where first_source is not null),
      'first_campaign_known', count(*) filter (where first_campaign is not null),
      'first_referral_code_known', count(*) filter (where first_ref is not null)
    ) from public.signup_attribution
  ),
  'anonymous_analytics_7d', (
    select jsonb_build_object(
      'events', count(*),
      'sessions', count(distinct session_id),
      'daily_visitor_hashes', count(distinct visitor),
      'events_with_utm_source', count(*) filter (where utm_source is not null)
    ) from public.analytics_events where at >= now() - interval '7 days'
  ),
  'authority_distribution', (
    select jsonb_build_object(
      'jobs_total', count(*),
      'scheduled', count(*) filter (where status='scheduled'),
      'claimed', count(*) filter (where status='claimed'),
      'sent_provider_or_web_adapter', count(*) filter (where status='sent'),
      'exported_not_sent', count(*) filter (where status='exported'),
      'dead_letter', count(*) filter (where status='dead_letter'),
      'retry_wait', count(*) filter (where status='retry_wait'),
      'indeterminate', count(*) filter (where status='indeterminate'),
      'attempts_total', coalesce(sum(attempts),0)
    ) from public.growth_distribution_jobs where worker_kind='authority'
  ),
  'qualified_prospects', (
    select jsonb_build_object(
      'total', count(*),
      'ready_for_review', count(*) filter (where stage='ready_for_review'),
      'approved_to_contact', count(*) filter (where stage='approved_to_contact'),
      'sent_recorded', count(*) filter (where stage='sent'),
      'approved_with_public_email', count(*) filter (where stage='approved_to_contact' and contact_public ~* '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' and not suppressed)
    ) from public.growth_prospects
  ),
  'verified_payments', (
    select jsonb_build_object(
      'success_records', count(*),
      'unique_paying_accounts', count(distinct user_id),
      'last_7d_success_records', count(*) filter (where paid_at >= now() - interval '7 days')
    ) from public.payments where status='success' and refunded_at is null
  ),
  'experiment_and_referrals', (
    select jsonb_build_object(
      'observed_engines', (select count(*) from public.growth_engine_observations),
      'signup_referrals', (select count(*) from public.referral_attributions),
      'measured_exposures', (select count(*) from public.experiment_exposures)
    )
  )
);
$snapshot$;
revoke all on function public.growth_funnel_truth_snapshot() from public, anon, authenticated;
grant execute on function public.growth_funnel_truth_snapshot() to service_role;
