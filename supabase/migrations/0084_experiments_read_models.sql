-- M28: read models (admin listing, "what we learned") and the ownership / grant boundary for every experiments function.
--
-- Rollback: drop functions experiments_api_list and experiments_api_learned; the ownership block is idempotent and harmless to leave.

-- Admin listing: experiments with hypothesis, guardrails, latest analysis, outcomes and decisions. Read-only.
create or replace function public.experiments_api_list(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('experiments', coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb))
  from (
    select e.created_at, jsonb_build_object(
      'id', e.id, 'key', e.exp_key, 'name', e.name, 'status', e.status, 'surface', e.surface,
      'area', (select s.area from public.experiment_surfaces s where s.surface_key = lower(e.surface)),
      'unit', e.unit, 'layer', jsonb_build_object('key', e.layer_key, 'start', e.layer_start, 'end', e.layer_end),
      'hypothesis', (select jsonb_build_object('statement', h.statement, 'status', h.status, 'prediction', e.prediction, 'demandObjectId', h.demand_object_id) from public.growth_hypotheses h where h.id = e.hypothesis_id),
      'primaryMetric', e.primary_metric, 'secondaryMetrics', e.secondary_metrics, 'guardrails', e.guardrails,
      'variants', (select jsonb_agg(jsonb_build_object('key', v->>'key', 'label', v->>'label', 'weight', (v->>'weight')::int, 'isControl', coalesce((v->>'isControl')::boolean, false))) from jsonb_array_elements(e.variants) v where jsonb_typeof(v) = 'object'),
      'sample', jsonb_build_object('minPerVariant', e.min_sample, 'plannedPerVariant', e.planned_sample, 'minDurationDays', e.min_duration_days, 'maxDurationDays', e.max_duration_days),
      'alpha', jsonb_build_object('level', e.alpha_level, 'spending', e.alpha_spending, 'maxLooks', e.max_looks),
      'preregisteredAt', e.preregistered_at, 'startedAt', e.started_at, 'endedAt', e.ended_at, 'stopKind', e.stop_kind, 'stopReason', e.stop_reason,
      'latestAnalysis', (select jsonb_build_object('id', a.id, 'asOf', a.as_of, 'recommendation', a.recommendation, 'blocking', a.blocking, 'isInterim', a.is_interim,
                          'informationFraction', a.information_fraction, 'winner', a.winner, 'reasons', a.reasons, 'counts', a.counts, 'result', a.result)
                         from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc limit 1),
      'outcomes', (select coalesce(jsonb_agg(jsonb_build_object('variant', o.variant, 'metric', o.metric, 'sampleSize', o.sample_size, 'value', o.metric_value, 'observedOn', o.observed_on, 'result', o.result) order by o.observed_on, o.variant), '[]'::jsonb)
                   from public.growth_experiment_outcomes o where o.experiment_id = e.id),
      'decisions', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'decision', d.decision, 'decidedAt', d.decided_at, 'decidedBy', d.decided_by, 'hypothesisOutcome', d.hypothesis_outcome,
                          'overrideReason', d.override_reason, 'growthDecisionId', d.growth_decision_id,
                          'observationIds', (select coalesce(jsonb_agg(x2.observation_id), '[]'::jsonb) from public.experiment_decision_observations x2 where x2.decision_id = d.id)) order by d.decided_at), '[]'::jsonb)
                    from public.experiment_decisions d where d.experiment_id = e.id),
      'exposed', (select count(*) from public.experiment_exposures ex where ex.experiment_id = e.id)
    ) as j
    from public.growth_experiments e
    where (p->>'status' is null or e.status = p->>'status')
    order by e.created_at desc
    limit least(greatest(coalesce((p->>'limit')::int, 100), 1), 200)
  ) x
$$;

-- "What we learned": the rows the TypeScript read model groups for growth demand, the authority planner and product prioritisation.
create or replace function public.experiments_api_learned(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('learnings', coalesce(jsonb_agg(jsonb_build_object(
      'experimentKey', e.exp_key, 'area', l.area, 'surface', l.surface, 'kind', l.kind, 'statement', l.statement, 'conclusive', l.conclusive,
      'hypothesisOutcome', l.hypothesis_outcome, 'demandObjectId', l.demand_object_id, 'decisionId', l.decision_id, 'decidedAt', d.decided_at) order by d.decided_at desc), '[]'::jsonb))
  from public.experiment_learnings l
  join public.experiment_decisions d on d.id = l.decision_id
  join public.growth_experiments e on e.id = l.experiment_id
  where (p->>'area' is null or l.area = p->>'area')
$$;

-- ───────────────────────── ownership and grants: the safety boundary ─────────────────────────
grant create on schema public to experiments_owner;  -- only for the ALTER ... OWNER below; revoked at the end
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'experiments\_api\_%' or p.proname in ('experiments_need', 'experiments_idem_check', 'experiments_idem_store')) loop
    execute format('alter function %s owner to experiments_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
revoke create on schema public from experiments_owner;
