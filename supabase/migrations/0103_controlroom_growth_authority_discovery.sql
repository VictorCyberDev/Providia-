-- Control Room expansion: GROWTH / AUTHORITY and SEARCH / DISCOVERY read models.
-- Read-only, service-role-only, per-metric probe isolation. Operator-authored decision summaries are truncated; no recipient,
-- contact, partner contact, referral code, user id or partner key is read. User-derived counts (referrals, ambassadors) use the k floor.
-- Search Console and public-API usage are NOT recorded anywhere in the database: this section reports only what exists
-- (the IndexNow submission ledger). The app layer states plainly that the rest is not connected.
-- Rollback: drop function if exists public.control_room_growth(timestamptz), public.control_room_discovery(timestamptz);

create or replace function public.control_room_growth(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'runs', public.control_room_probe($q$
      select jsonb_build_object(
        'last', (select jsonb_build_object('kind', kind, 'status', status, 'started_at', started_at, 'completed_at', completed_at, 'steps_done', steps_done)
                 from public.growth_runs order by started_at desc, id desc limit 1),
        'by_status_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
           select status, count(*) as n from public.growth_runs where started_at >= $1 - interval '30 days' group by 1) s))
    $q$, array['public.growth_runs'], p_now),

    'signals', public.control_room_probe($q$
      select jsonb_build_object(
        'ingested_7d', count(*) filter (where created_at >= $1 - interval '7 days'),
        'ingested_30d', count(*),
        'latest_at', max(created_at),
        'by_kind_30d', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (
           select kind, count(*) as n from public.growth_signals where created_at >= $1 - interval '30 days' group by 1) s))
      from public.growth_signals where created_at >= $1 - interval '30 days'
    $q$, array['public.growth_signals'], p_now),

    -- Top demand objects by priority with the stored score breakdown (the explanation of the score).
    'demand_top', public.control_room_probe($q$
      select jsonb_build_object(
        'active', (select count(*) from public.growth_demand_objects where status = 'active'),
        'top', (select coalesce(jsonb_agg(d order by (d ->> 'priority_score')::numeric desc nulls last), '[]'::jsonb) from (
          select jsonb_build_object('intent', left(intent, 160), 'audience', audience, 'geography', geography, 'lifecycle_stage', lifecycle_stage,
                 'related_entity_type', related_entity_type, 'priority_score', priority_score, 'score_breakdown', score_breakdown,
                 'scored_at', scored_at, 'last_observed_at', last_observed_at) as d
          from public.growth_demand_objects where status = 'active'
          order by priority_score desc nulls last, id limit 10) x))
    $q$, array['public.growth_demand_objects'], p_now),

    'decisions_recent', public.control_room_probe($q$
      select jsonb_build_object(
        'total_30d', (select count(*) from public.growth_decisions where decided_at >= $1 - interval '30 days'),
        'recent', (select coalesce(jsonb_agg(d), '[]'::jsonb) from (
          select jsonb_build_object('kind', kind, 'subject_type', subject_type, 'summary', left(summary, 200), 'outcome', left(coalesce(outcome::text, ''), 120),
                 'no_evidence_reason', left(coalesce(no_evidence_reason::text, ''), 120), 'decided_at', decided_at) as d
          from public.growth_decisions order by decided_at desc, id desc limit 10) x))
    $q$, array['public.growth_decisions'], p_now),

    'newsroom', public.control_room_probe($q$
      select jsonb_build_object(
        'editions_30d', count(*),
        'no_news_30d', count(*) filter (where no_news),
        'last_edition_date', max(edition_date),
        'last_compiled_at', max(compiled_at),
        'compile_runs_by_status_30d', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (
           select status, count(*) as n from public.authority_compile_runs where started_at >= $1 - interval '30 days' group by 1) s))
      from public.today_editions where compiled_at >= $1 - interval '30 days'
    $q$, array['public.today_editions', 'public.authority_compile_runs'], p_now),

    'distribution', public.control_room_probe($q$
      select jsonb_build_object(
        'by_state', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_distribution_jobs group by 1) s),
        'dead_letter', count(*) filter (where status = 'dead_letter'),
        'indeterminate', count(*) filter (where status = 'indeterminate'),
        'oldest_pending_created_at', min(created_at) filter (where status in ('queued', 'scheduled', 'retry_wait', 'claimed')),
        'oldest_dead_letter_at', min(dead_lettered_at) filter (where status = 'dead_letter'))
      from public.growth_distribution_jobs
    $q$, array['public.growth_distribution_jobs'], p_now),

    -- Referral activation funnel. Attribution status by count; funnel events in the last 30 days by kind. Both user-derived => k floor.
    'referral_funnel', public.control_room_probe($q$
      select jsonb_build_object(
        'attributions_by_status', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', status, 'n', n)) from (
           select status, count(*) as n from public.referral_attributions group by 1) s), '[]'::jsonb)),
        'events_30d_by_kind', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', kind, 'n', n)) from (
           select kind, count(*) as n from public.referral_funnel_events where occurred_at >= $1 - interval '30 days' group by 1) s), '[]'::jsonb)))
    $q$, array['public.referral_attributions', 'public.referral_funnel_events'], p_now),

    'ambassadors', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', status, 'n', n)), '[]'::jsonb))
      from (select status, count(*) as n from public.ambassadors group by 1) t
    $q$, array['public.ambassadors'], p_now),

    -- Partners are organisations, not users: no floor.
    'partners', public.control_room_probe($q$
      select jsonb_build_object('by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_partners group by 1) s),
                                'outreach_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_outreach group by 1) o))
    $q$, array['public.growth_partners', 'public.growth_outreach'], p_now),

    'widgets', public.control_room_probe($q$
      select jsonb_build_object(
        'loads_7d', coalesce(sum(loads) filter (where day >= ($1 - interval '7 days')::date), 0),
        'loads_30d', coalesce(sum(loads), 0),
        'latest_day', max(day),
        'by_widget_30d', (select coalesce(jsonb_object_agg(widget, n), '{}'::jsonb) from (
           select widget, sum(loads) as n from public.widget_daily_counts where day >= ($1 - interval '30 days')::date group by 1) s))
      from public.widget_daily_counts where day >= ($1 - interval '30 days')::date
    $q$, array['public.widget_daily_counts'], p_now),

    -- Running experiments with the latest recorded analysis. No analysis row => the UI says "no analysis recorded", never "clear".
    'experiments', public.control_room_probe($q$
      select jsonb_build_object(
        'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) as n from public.growth_experiments group by 1) s),
        'running', (select coalesce(jsonb_agg(r order by r ->> 'started_at'), '[]'::jsonb) from (
          select jsonb_build_object('exp_key', e.exp_key, 'surface', e.surface, 'started_at', e.started_at,
                 'guardrails_defined', case when jsonb_typeof(e.guardrails) = 'array' then jsonb_array_length(e.guardrails) else 0 end,
                 'latest_analysis', (select jsonb_build_object('taken_at', a.taken_at, 'recommendation', a.recommendation, 'blocking', a.blocking,
                                            'is_interim', a.is_interim, 'reason_codes', a.reason_codes)
                                     from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc, a.id desc limit 1)) as r
          from public.growth_experiments e where e.status = 'running' order by e.started_at limit 20) x))
    $q$, array['public.growth_experiments', 'public.experiment_analyses'], p_now)
  ));
$$;

create or replace function public.control_room_discovery(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- IndexNow ledger: one row per URL (the latest submitted content hash), so counts are URLs, not submissions.
    'indexnow', public.control_room_probe($q$
      select jsonb_build_object(
        'urls_in_ledger', count(*),
        'submitted_24h', count(*) filter (where submitted_at >= $1 - interval '24 hours'),
        'submitted_7d', count(*) filter (where submitted_at >= $1 - interval '7 days'),
        'last_submitted_at', max(submitted_at))
      from public.discovery_indexnow_submissions
    $q$, array['public.discovery_indexnow_submissions'], p_now)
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
