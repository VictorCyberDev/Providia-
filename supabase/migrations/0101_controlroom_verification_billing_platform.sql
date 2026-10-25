-- Control Room expansion: VERIFICATION, BILLING (aggregate only) and PLATFORM HEALTH read models.
-- Same contract as 0100: read-only, service-role-only, per-metric probe isolation, no user ids, no free text.
-- Rollback: drop function if exists public.control_room_verification(timestamptz), public.control_room_billing(timestamptz), public.control_room_platform(timestamptz);

-- ---------------------------------------------------------------------------------------------------------------------
-- VERIFICATION (M3 provenance, evidence, flags, change history)
-- "Stale verification" is a REPORTING threshold (a strict-verified cycle whose verified_at is older than 90 days, or a cycle
-- already in reverify_required). It never changes a verification state.
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_verification(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'sources', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'unavailable', count(*) filter (where status = 'unavailable'),
        'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.opportunity_sources group by 1) s),
        'by_tier', (select coalesce(jsonb_object_agg('tier_' || tier, n), '{}'::jsonb) from (select tier, count(*) as n from public.opportunity_sources group by 1) s))
      from public.opportunity_sources
    $q$, array['public.opportunity_sources'], p_now),

    'snapshots', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'last_30d', count(*) filter (where fetched_at >= $1 - interval '30 days'),
        'unreadable_30d', count(*) filter (where fetched_at >= $1 - interval '30 days' and not available),
        'latest_fetched_at', max(fetched_at))
      from public.opportunity_source_snapshots
    $q$, array['public.opportunity_source_snapshots'], p_now),

    'evidence', public.control_room_probe($q$
      select jsonb_build_object(
        'total', count(*),
        'cycles_with_evidence', count(distinct cycle_id),
        'by_evidence_status', (select coalesce(jsonb_object_agg(evidence_status, n), '{}'::jsonb) from (select evidence_status, count(*) as n from public.opportunity_fact_evidence group by 1) s),
        'by_review_state', (select coalesce(jsonb_object_agg(review_state, n), '{}'::jsonb) from (select review_state, count(*) as n from public.opportunity_fact_evidence group by 1) s))
      from public.opportunity_fact_evidence
    $q$, array['public.opportunity_fact_evidence'], p_now),

    'cycles_verification', public.control_room_probe($q$
      select jsonb_build_object(
        'cycles', count(*),
        'strict_verified', count(*) filter (where strict_verified),
        'stale_verified_90d', count(*) filter (where strict_verified and verified_at < $1 - interval '90 days'),
        'reverify_required', count(*) filter (where editorial_state = 'reverify_required'),
        'source_unavailable', count(*) filter (where editorial_state = 'source_unavailable'),
        'by_state', (select coalesce(jsonb_object_agg(editorial_state, n), '{}'::jsonb) from (select editorial_state, count(*) as n from public.opportunity_cycle_editorial_state group by 1) s))
      from public.opportunity_cycle_editorial_state
    $q$, array['public.opportunity_cycle_editorial_state'], p_now),

    'open_flags', public.control_room_probe($q$
      select jsonb_build_object(
        'open', count(*),
        'oldest_raised_at', min(raised_at),
        'cycles_affected', count(distinct cycle_id),
        'by_fact', (select coalesce(jsonb_object_agg(fact_key, n), '{}'::jsonb) from (select fact_key, count(*) as n from public.source_fact_flags where flag_state = 'open' group by 1) s))
      from public.source_fact_flags where flag_state = 'open'
    $q$, array['public.source_fact_flags'], p_now),

    'material_changes_30d', public.control_room_probe($q$
      select jsonb_build_object(
        'material', count(*) filter (where materiality = 'material'),
        'critical', count(*) filter (where materiality = 'critical'),
        'cycles_affected', count(distinct cycle_id) filter (where materiality in ('material', 'critical')),
        'by_type', (select coalesce(jsonb_object_agg(change_type, n), '{}'::jsonb) from (
           select change_type, count(*) as n from public.opportunity_change_events
           where detected_at >= $1 - interval '30 days' and materiality in ('material', 'critical') group by 1) s))
      from public.opportunity_change_events where detected_at >= $1 - interval '30 days'
    $q$, array['public.opportunity_change_events'], p_now)
  ));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- BILLING (aggregate only). No reference, user id, subscription code, customer code, amount per person or card data is read.
-- The recurring-subscription tables (migration 0036) may be unapplied: that is reported as not_connected, which the UI
-- words as "recurring billing not enabled".
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_billing(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- Plan state mirrors my_plan(): paid_until in the future => paid; else plan = plus and not past plus_until => by plus_source; else lapsed / free.
    'plan_states', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select case
              when paid_until > $1 then 'plus_paid'
              when plan = 'plus' and (plus_until is null or plus_until > $1) then 'plus_' || coalesce(plus_source, 'unspecified')
              when plan = 'plus' or paid_until is not null then 'lapsed'
              else 'free' end as label, count(*) as n
            from public.profiles group by 1) t
    $q$, array['public.profiles'], p_now),

    'payments_by_status', public.control_room_probe($q$
      select jsonb_build_object(
        'days_30', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.payments where created_at >= $1 - interval '30 days' group by 1) s), '[]'::jsonb)),
        'days_7', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.payments where created_at >= $1 - interval '7 days' group by 1) s), '[]'::jsonb)),
        'latest_paid_at', (select max(paid_at) from public.payments))
    $q$, array['public.payments'], p_now),

    'recurring', public.control_room_probe($q$
      select jsonb_build_object(
        'plans_active', (select count(*) from public.billing_plans where active),
        'subscriptions', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
            select status, count(*) as n from public.billing_subscriptions group by 1) s), '[]'::jsonb)))
    $q$, array['public.billing_subscriptions', 'public.billing_plans'], p_now),

    'webhooks', public.control_room_probe($q$
      select jsonb_build_object(
        'recorded_total', count(*),
        'last_received_at', max(received_at),
        'outcomes_7d', (select coalesce(jsonb_object_agg(outcome, n), '{}'::jsonb) from (
           select outcome, count(*) as n from public.billing_webhook_events where received_at >= $1 - interval '7 days' group by 1) s))
      from public.billing_webhook_events
    $q$, array['public.billing_webhook_events'], p_now)
  ));
$$;

-- ---------------------------------------------------------------------------------------------------------------------
-- PLATFORM HEALTH: errors by release (no messages, stacks, paths or user agents), the pg_cron scheduler ledger when readable,
-- and the last observable effect of each scheduled job. A cron run recorded as "succeeded" means the scheduler's HTTP call was
-- made, not that the job's work succeeded.
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.control_room_platform(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'errors_by_release', public.control_room_probe($q$
      select jsonb_build_object(
        'total_24h', (select count(*) from public.error_events where at >= $1 - interval '24 hours'),
        'total_7d', (select count(*) from public.error_events where at >= $1 - interval '7 days'),
        'releases', (select coalesce(jsonb_agg(r order by (r ->> 'errors_7d')::int desc), '[]'::jsonb) from (
          select jsonb_build_object(
                   'release', coalesce(left(git_sha, 12), left(deployment_id, 24), 'unknown'),
                   'errors_7d', count(*), 'distinct_errors', count(distinct hash), 'last_seen', max(at)) as r
          from public.error_events where at >= $1 - interval '7 days'
          group by coalesce(left(git_sha, 12), left(deployment_id, 24), 'unknown')
          order by count(*) desc limit 10) x))
    $q$, array['public.error_events'], p_now),

    -- pg_cron ledger (schema cron). Needs read access to cron.job and cron.job_run_details; otherwise not_connected / unavailable.
    'cron_scheduler', public.control_room_probe($q$
      select coalesce(jsonb_agg(jsonb_build_object('job', j.jobname, 'schedule', j.schedule, 'active', j.active,
               'last_start', r.start_time, 'last_status', r.status) order by j.jobname), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.start_time, d.status from cron.job_run_details d
                         where d.jobid = j.jobid and d.start_time >= $1 - interval '7 days'
                         order by d.start_time desc limit 1) r on true
    $q$, array['cron.job', 'cron.job_run_details'], p_now),

    -- Last observable effect per job, from the tables each job writes. One probe per source so a missing table only blanks its own row.
    'effects', jsonb_build_object(
      'discover', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(first_seen)) from public.collected_posts$q$, array['public.collected_posts'], p_now),
      'process', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(processed_at)) from public.collected_posts$q$, array['public.collected_posts'], p_now),
      'recheck', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(fetched_at)) from public.opportunity_source_snapshots$q$, array['public.opportunity_source_snapshots'], p_now),
      'growth', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(updated_at)) from public.growth_runs$q$, array['public.growth_runs'], p_now),
      'authority', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(coalesce(finished_at, started_at))) from public.authority_compile_runs$q$, array['public.authority_compile_runs'], p_now),
      'distribution', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(updated_at)) from public.growth_distribution_jobs$q$, array['public.growth_distribution_jobs'], p_now),
      'indexnow', public.control_room_probe($q$select jsonb_build_object('last_effect_at', max(submitted_at)) from public.discovery_indexnow_submissions$q$, array['public.discovery_indexnow_submissions'], p_now)
    )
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
