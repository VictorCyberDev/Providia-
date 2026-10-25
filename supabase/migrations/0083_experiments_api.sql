-- M28: the experiments verb functions (define, start, stop, exposure, metric, counts, analysis snapshot, decision).
--
-- All are SECURITY DEFINER, pinned search_path, owned by experiments_owner (0084) and executable by service_role only.
-- Errors are raised as 'experiments:<code>' so the HTTP layer can map them to 4xx. Every write verb is idempotent: either by
-- an Idempotency-Key (request hash stored, same key + different payload is refused) or by a natural unique key.
-- The SQL re-enforces the rules the TypeScript domain enforces: nothing here trusts the caller to have validated.
-- Rollback: drop every function named experiments_api_* / experiments_idem_* / experiments_need.

create or replace function public.experiments_need(p jsonb, k text) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p is null or jsonb_typeof(p) <> 'object' or p->>k is null or btrim(p->>k) = '' then
    raise exception 'experiments:missing_%', k using errcode = 'P0001';
  end if;
  return p->>k;
end $$;

create or replace function public.experiments_idem_check(p_verb text, p_key text, p_hash text) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
declare r record;
begin
  if p_key is null or length(p_key) < 8 or length(p_key) > 128 then
    raise exception 'experiments:bad_idempotency_key' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('exp:' || p_verb || ':' || p_key, 0));
  select request_hash, response into r from public.experiment_idempotency where verb = p_verb and idem_key = p_key;
  if not found then return null; end if;
  if r.request_hash <> p_hash then raise exception 'experiments:idempotency_key_reused' using errcode = 'P0001'; end if;
  return r.response || '{"replayed":true}'::jsonb;
end $$;

create or replace function public.experiments_idem_store(p_verb text, p_key text, p_hash text, p_response jsonb) returns jsonb
language plpgsql set search_path = public, pg_temp as $$
begin
  insert into public.experiment_idempotency (verb, idem_key, request_hash, response) values (p_verb, p_key, p_hash, p_response) on conflict do nothing;
  return p_response;
end $$;

-- ───────────────────────── define (draft, pre-registration content complete) ─────────────────────────
create or replace function public.experiments_api_define(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; d jsonb := p->'definition'; v_hyp uuid; v_exp uuid; e public.growth_experiments; v_problems text[];
begin
  v_prev := public.experiments_idem_check('define', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if d is null or jsonb_typeof(d) <> 'object' then raise exception 'experiments:missing_definition' using errcode = 'P0001'; end if;
  if exists (select 1 from public.growth_experiments where exp_key = public.experiments_need(d, 'key')) then raise exception 'experiments:exp_key_taken' using errcode = 'P0001'; end if;
  if exists (select 1 from public.growth_hypotheses where hyp_key = 'exp:' || (d->>'key')) then raise exception 'experiments:exp_key_taken' using errcode = 'P0001'; end if;
  insert into public.growth_hypotheses (hyp_key, statement, demand_object_id, status)
  values ('exp:' || (d->>'key'), left(public.experiments_need(d->'hypothesis', 'statement'), 1000), nullif(d->'hypothesis'->>'demandObjectId', '')::uuid, 'open')
  returning id into v_hyp;
  insert into public.growth_experiments (exp_key, hypothesis_id, name, variants, primary_metric, min_sample, status, surface, unit, layer_key, layer_start, layer_end, salt,
      population, prediction, secondary_metrics, guardrails, min_duration_days, max_duration_days, planned_sample, alpha_level, alpha_spending, max_looks, billing_optin, definition)
  values (d->>'key', v_hyp, left(public.experiments_need(d, 'name'), 200), d->'variants', left(public.experiments_need(d->'primaryMetric', 'key'), 80),
      (d->'sample'->>'minPerVariant')::int, 'planned', d->>'surface', d->>'unit', d->'layer'->>'key', (d->'layer'->>'start')::int, (d->'layer'->>'end')::int, d->>'salt',
      coalesce(d->'population', '{}'::jsonb), d->'hypothesis'->'prediction', coalesce(d->'secondaryMetrics', '[]'::jsonb), coalesce(d->'guardrails', '[]'::jsonb),
      (d->'sample'->>'minDurationDays')::int, (d->'sample'->>'maxDurationDays')::int, (d->'sample'->>'plannedPerVariant')::int,
      coalesce((d->'alpha'->>'level')::numeric, 0.05), coalesce(d->'alpha'->>'spending', 'none'), coalesce((d->'alpha'->>'maxLooks')::int, 1), d->'billingOptIn', d)
  returning id into v_exp;
  -- A definition that could never be pre-registered is refused now, not at start.
  select * into e from public.growth_experiments where id = v_exp;
  v_problems := public.experiments_prereg_problems(e);
  if array_length(v_problems, 1) > 0 then
    raise exception 'experiments:prereg_incomplete:%', array_to_string(v_problems, ',') using errcode = 'P0001';
  end if;
  return public.experiments_idem_store('define', p_key, v_hash, jsonb_build_object('experimentId', v_exp, 'hypothesisId', v_hyp, 'status', 'planned', 'startable', true));
end $$;

create or replace function public.experiments_api_start(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; e public.growth_experiments;
begin
  v_prev := public.experiments_idem_check('start', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'planned' then raise exception 'experiments:bad_transition' using errcode = 'P0001'; end if;
  -- The guard trigger validates the whole pre-registration, hashes and freezes the definition, and checks layer exclusivity.
  update public.growth_experiments set preregistered_at = now(), status = 'running', started_at = now(), updated_at = now() where id = v_id returning * into e;
  return public.experiments_idem_store('start', p_key, v_hash, jsonb_build_object('experimentId', v_id, 'status', e.status, 'startedAt', e.started_at, 'definitionHash', e.definition_hash));
end $$;

create or replace function public.experiments_api_stop(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_hash text := md5(p::text); v_prev jsonb; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; e public.growth_experiments; v_kind text := coalesce(p->>'kind', 'manual');
begin
  v_prev := public.experiments_idem_check('stop', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if v_kind not in ('manual', 'guardrail', 'srm', 'data_integrity', 'harm') then raise exception 'experiments:bad_stop_kind' using errcode = 'P0001'; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status not in ('planned', 'running') then raise exception 'experiments:bad_transition' using errcode = 'P0001'; end if;
  update public.growth_experiments set status = 'stopped', ended_at = now(), stop_kind = v_kind, stop_reason = left(public.experiments_need(p, 'reason'), 2000), updated_at = now() where id = v_id;
  return public.experiments_idem_store('stop', p_key, v_hash, jsonb_build_object('experimentId', v_id, 'status', 'stopped', 'stopKind', v_kind));
end $$;

-- ───────────────────────── reads used by the service layer ─────────────────────────
create or replace function public.experiments_api_get(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments;
begin
  select * into e from public.growth_experiments
   where (p ? 'experiment_id' and id = (p->>'experiment_id')::uuid) or (p ? 'exp_key' and exp_key = p->>'exp_key') limit 1;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', e.id, 'key', e.exp_key, 'status', e.status, 'startedAt', e.started_at, 'endedAt', e.ended_at, 'preregisteredAt', e.preregistered_at,
    'definition', e.definition, 'definitionHash', e.definition_hash,
    'previousInformationFraction', coalesce((select max(information_fraction) from public.experiment_analyses a where a.experiment_id = e.id and a.is_interim), 0),
    'latestAnalysis', (select jsonb_build_object('id', a.id, 'recommendation', a.recommendation, 'counts', a.counts, 'asOf', a.as_of)
                       from public.experiment_analyses a where a.experiment_id = e.id order by a.taken_at desc limit 1));
end $$;

-- One stored analysis snapshot (the full AnalysisResult is kept in `result`), used when recording a decision.
create or replace function public.experiments_api_get_analysis(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.experiment_analyses;
begin
  select * into a from public.experiment_analyses where id = (public.experiments_need(p, 'analysis_id'))::uuid and experiment_id = (public.experiments_need(p, 'experiment_id'))::uuid;
  if not found then raise exception 'experiments:analysis_not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object('id', a.id, 'experimentId', a.experiment_id, 'asOf', a.as_of, 'recommendation', a.recommendation, 'blocking', a.blocking, 'isInterim', a.is_interim,
    'informationFraction', a.information_fraction, 'winner', a.winner, 'reasonCodes', to_jsonb(a.reason_codes), 'reasons', a.reasons, 'counts', a.counts, 'result', a.result);
end $$;

-- Minimal config the SSR assignment needs: nothing about guardrails, hypotheses or metrics.
create or replace function public.experiments_api_running_config(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('experiments', coalesce(jsonb_agg(jsonb_build_object(
      'key', e.exp_key, 'status', e.status, 'salt', e.salt, 'unit', e.unit, 'surface', e.surface,
      'layer', jsonb_build_object('key', e.layer_key, 'start', e.layer_start, 'end', e.layer_end),
      'variants', (select jsonb_agg(jsonb_build_object('key', v->>'key', 'weight', (v->>'weight')::int, 'isControl', coalesce((v->>'isControl')::boolean, false)) order by ord)
                   from jsonb_array_elements(e.variants) with ordinality as t(v, ord)),
      'population', e.population) order by e.exp_key), '[]'::jsonb))
  from public.growth_experiments e where e.status = 'running' and e.preregistered_at is not null
$$;

-- ───────────────────────── exposure and metric events ─────────────────────────
create or replace function public.experiments_api_log_exposure(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_hash text := public.experiments_need(p, 'subject_hash'); v_var text := public.experiments_need(p, 'variant'); v_id uuid;
begin
  select * into e from public.growth_experiments where exp_key = public.experiments_need(p, 'exp_key');
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'running' then return jsonb_build_object('logged', false, 'reason', 'not_running'); end if;
  if not exists (select 1 from jsonb_array_elements(e.variants) v where v->>'key' = v_var) then raise exception 'experiments:unknown_variant' using errcode = 'P0001'; end if;
  insert into public.experiment_exposures (experiment_id, subject_hash, variant) values (e.id, v_hash, v_var) on conflict (experiment_id, subject_hash) do nothing returning id into v_id;
  return jsonb_build_object('logged', v_id is not null, 'reason', case when v_id is null then 'already_exposed' else 'logged' end);
end $$;

create or replace function public.experiments_api_record_metric(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_hash text := public.experiments_need(p, 'subject_hash'); v_metric text := public.experiments_need(p, 'metric'); v_id uuid;
begin
  select * into e from public.growth_experiments where exp_key = public.experiments_need(p, 'exp_key');
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.status <> 'running' then return jsonb_build_object('recorded', false, 'reason', 'not_running'); end if;
  if not (v_metric = e.primary_metric
          or exists (select 1 from jsonb_array_elements(e.secondary_metrics) m where m->>'key' = v_metric)
          or exists (select 1 from jsonb_array_elements(e.guardrails) g where g->>'metric' = v_metric)) then
    raise exception 'experiments:undeclared_metric' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.experiment_exposures x where x.experiment_id = e.id and x.subject_hash = v_hash) then
    return jsonb_build_object('recorded', false, 'reason', 'not_exposed');
  end if;
  insert into public.experiment_metric_events (experiment_id, subject_hash, metric) values (e.id, v_hash, v_metric)
  on conflict (experiment_id, subject_hash, metric) do nothing returning id into v_id;
  return jsonb_build_object('recorded', v_id is not null, 'reason', case when v_id is null then 'already_recorded' else 'recorded' end);
end $$;

-- Per-variant exposed units and per-metric converted units (distinct subjects, only ever exposed subjects).
create or replace function public.experiments_api_counts(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare e public.growth_experiments; v_out jsonb := '{}'::jsonb; v jsonb; m text; v_metrics jsonb := '{}'::jsonb; v_n int; metrics text[];
begin
  select * into e from public.growth_experiments where id = (public.experiments_need(p, 'experiment_id'))::uuid;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  metrics := array(select distinct x from (
      select e.primary_metric as x
      union select m2->>'key' from jsonb_array_elements(e.secondary_metrics) m2
      union select g->>'metric' from jsonb_array_elements(e.guardrails) g) s where x is not null);
  for v in select * from jsonb_array_elements(e.variants) loop
    v_metrics := '{}'::jsonb;
    foreach m in array metrics loop
      select count(*) into v_n from public.experiment_metric_events ev
        join public.experiment_exposures ex on ex.experiment_id = ev.experiment_id and ex.subject_hash = ev.subject_hash
       where ev.experiment_id = e.id and ev.metric = m and ex.variant = v->>'key' and ev.occurred_at >= ex.first_exposed_at;
      v_metrics := v_metrics || jsonb_build_object(m, v_n);
    end loop;
    select count(*) into v_n from public.experiment_exposures where experiment_id = e.id and variant = v->>'key';
    v_out := v_out || jsonb_build_object(v->>'key', jsonb_build_object('exposed', v_n, 'metrics', v_metrics));
  end loop;
  return jsonb_build_object('experimentId', e.id, 'status', e.status, 'startedAt', e.started_at, 'definitionHash', e.definition_hash, 'variants', v_out);
end $$;

-- ───────────────────────── analysis snapshot ─────────────────────────
create or replace function public.experiments_api_save_analysis(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; e public.growth_experiments; v_id uuid := (public.experiments_need(p, 'experiment_id'))::uuid; v_rec text := public.experiments_need(p, 'recommendation');
  v_blocking boolean := coalesce((p->>'blocking')::boolean, false); v_win text := nullif(p->>'winner', ''); v_stop text := nullif(p->'stop'->>'kind', ''); v_an uuid;
  v_asof timestamptz := (public.experiments_need(p, 'as_of'))::timestamptz; v jsonb; live_n int; live_x int; k text; v_stopped boolean := false;
begin
  v_prev := public.experiments_idem_check('save_analysis', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  select * into e from public.growth_experiments where id = v_id for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  if e.preregistered_at is null or e.status = 'planned' then raise exception 'experiments:not_started' using errcode = 'P0001'; end if;
  if p->>'definition_hash' is distinct from e.definition_hash then raise exception 'experiments:definition_changed' using errcode = 'P0001'; end if;
  -- The snapshot can never claim more units than were really observed (counts only grow).
  for v in select * from jsonb_array_elements(e.variants) loop
    k := v->>'key';
    select count(*) into live_n from public.experiment_exposures where experiment_id = e.id and variant = k;
    select count(*) into live_x from public.experiment_metric_events ev join public.experiment_exposures ex on ex.experiment_id = ev.experiment_id and ex.subject_hash = ev.subject_hash
      where ev.experiment_id = e.id and ev.metric = e.primary_metric and ex.variant = k;
    if coalesce((p->'counts'->k->>'exposed')::int, 0) > live_n or coalesce((p->'counts'->k->>'converted')::int, 0) > live_x then
      raise exception 'experiments:counts_exceed_observed' using errcode = 'P0001';
    end if;
  end loop;
  if v_rec = 'ship' then
    if v_blocking or v_win is null or not exists (select 1 from jsonb_array_elements(e.variants) x where x->>'key' = v_win and not coalesce((x->>'isControl')::boolean, false)) then
      raise exception 'experiments:ship_needs_winner' using errcode = 'P0001';
    end if;
    if (v_asof - e.started_at) < make_interval(days => e.min_duration_days) then raise exception 'experiments:ship_below_minimum' using errcode = 'P0001'; end if;
    for v in select * from jsonb_array_elements(e.variants) loop
      if coalesce((p->'counts'->(v->>'key')->>'exposed')::int, 0) < e.min_sample then raise exception 'experiments:ship_below_minimum' using errcode = 'P0001'; end if;
    end loop;
  end if;
  insert into public.experiment_analyses (experiment_id, as_of, definition_hash, recommendation, blocking, is_interim, information_fraction, winner, reason_codes, reasons, counts, result)
  values (e.id, v_asof, e.definition_hash, v_rec, v_blocking, coalesce((p->>'is_interim')::boolean, false), least(greatest(coalesce((p->>'information_fraction')::numeric, 0), 0), 1), v_win,
          array(select jsonb_array_elements_text(coalesce(p->'reason_codes', '[]'::jsonb))), coalesce(p->'reasons', '[]'::jsonb), p->'counts', coalesce(p->'result', '{}'::jsonb))
  returning id into v_an;
  if v_stop is not null and e.status = 'running' then
    if v_stop not in ('guardrail', 'srm', 'data_integrity') then raise exception 'experiments:bad_stop_kind' using errcode = 'P0001'; end if;
    update public.growth_experiments set status = 'stopped', ended_at = now(), stop_kind = v_stop, stop_reason = left(coalesce(p->'reasons'->>0, v_stop), 2000), updated_at = now() where id = e.id;
    v_stopped := true;
  end if;
  return public.experiments_idem_store('save_analysis', p_key, v_hash, jsonb_build_object('analysisId', v_an, 'stopped', v_stopped));
end $$;

-- ───────────────────────── decision (+ learning artifact, outcomes, decision-log mirror) ─────────────────────────
create or replace function public.experiments_api_record_decision(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_hash text := md5(p::text); v_prev jsonb; e public.growth_experiments; a public.experiment_analyses; l jsonb := p->'learning';
  v_dec text := public.experiments_need(p, 'decision'); v_reason text := nullif(btrim(coalesce(p->>'override_reason', '')), ''); v_out text; v_id uuid; v_growth uuid; v_learn uuid;
  o text; v jsonb; v_res text; v_n int; v_rate numeric; v_obs_ok int;
begin
  v_prev := public.experiments_idem_check('record_decision', p_key, v_hash); if v_prev is not null then return v_prev; end if;
  if v_dec not in ('ship', 'stop', 'extend', 'inconclusive') then raise exception 'experiments:bad_decision' using errcode = 'P0001'; end if;
  select * into e from public.growth_experiments where id = (public.experiments_need(p, 'experiment_id'))::uuid for update;
  if not found then raise exception 'experiments:not_found' using errcode = 'P0001'; end if;
  select * into a from public.experiment_analyses where id = (public.experiments_need(p, 'analysis_id'))::uuid and experiment_id = e.id;
  if not found then raise exception 'experiments:analysis_not_found' using errcode = 'P0001'; end if;
  -- Hard rules, identical to src/domain/experiments/learning.ts validateDecision.
  if v_dec = 'ship' and a.recommendation <> 'ship' then raise exception 'experiments:ship_not_supported' using errcode = 'P0001'; end if;
  if a.blocking and v_dec <> 'stop' then raise exception 'experiments:blocking_requires_stop' using errcode = 'P0001'; end if;
  if v_dec <> a.recommendation and v_dec <> 'ship' and not (a.blocking and v_dec = 'stop') and (v_reason is null or length(v_reason) < 20) then
    raise exception 'experiments:override_reason_required' using errcode = 'P0001';
  end if;
  if l is null or jsonb_typeof(l) <> 'object' then raise exception 'experiments:missing_learning' using errcode = 'P0001'; end if;
  if (l->>'kind') = 'adopt_variant' and v_dec <> 'ship' then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;
  if coalesce((l->>'conclusive')::boolean, false) and (l->>'kind') not in ('adopt_variant', 'keep_control') then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;

  v_out := case when v_dec = 'ship' then 'supported'
                when v_dec = 'stop' and a.recommendation = 'stop' and not a.blocking and ('significant_harm' = any (a.reason_codes) or 'interim_harm' = any (a.reason_codes)) then 'refuted'
                else 'inconclusive' end;
  if coalesce((l->>'conclusive')::boolean, false) and v_out = 'inconclusive' then raise exception 'experiments:learning_mismatch' using errcode = 'P0001'; end if;

  -- Cited observations must exist.
  if jsonb_typeof(coalesce(p->'observation_ids', '[]'::jsonb)) <> 'array' then raise exception 'experiments:bad_observation_ids' using errcode = 'P0001'; end if;
  select count(*) into v_obs_ok from public.growth_demand_observations where id in (select (jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)))::uuid);
  if v_obs_ok <> (select count(distinct x) from jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)) x) then raise exception 'experiments:foreign_observation' using errcode = 'P0001'; end if;

  -- Mirror into the M18 decision log when observations are cited (that log requires evidence ids).
  if v_obs_ok > 0 then
    insert into public.growth_decisions (kind, subject_type, subject_id, summary, rationale, outcome, decided_by)
    values ('experiment', 'experiment', e.id::text, left(coalesce(l->>'statement', v_dec), 500), left(array_to_string(array(select jsonb_array_elements_text(a.reasons)), ' '), 4000),
            jsonb_build_object('experimentKey', e.exp_key, 'decision', v_dec, 'analysisId', a.id, 'hypothesisOutcome', v_out), left(coalesce(nullif(p->>'decided_by', ''), 'operator'), 120))
    returning id into v_growth;
    for o in select distinct jsonb_array_elements_text(p->'observation_ids') loop
      insert into public.growth_decision_evidence (decision_id, observation_id, note) values (v_growth, o::uuid, 'cited by experiment ' || e.exp_key) on conflict do nothing;
    end loop;
  end if;

  insert into public.experiment_decisions (experiment_id, analysis_id, decision, override_reason, hypothesis_outcome, growth_decision_id, decided_by)
  values (e.id, a.id, v_dec, v_reason, v_out, v_growth, left(coalesce(nullif(p->>'decided_by', ''), 'operator'), 120))
  on conflict (analysis_id, decision) do nothing returning id into v_id;
  if v_id is null then raise exception 'experiments:decision_already_recorded' using errcode = 'P0001'; end if;

  for o in select distinct jsonb_array_elements_text(coalesce(p->'observation_ids', '[]'::jsonb)) loop
    insert into public.experiment_decision_observations (decision_id, observation_id) values (v_id, o::uuid) on conflict do nothing;
  end loop;

  insert into public.experiment_learnings (experiment_id, decision_id, area, surface, kind, statement, conclusive, hypothesis_outcome, winner, effect, demand_object_id)
  values (e.id, v_id, nullif(l->>'area', ''), left(coalesce(l->>'surface', e.surface), 80), l->>'kind', left(l->>'statement', 4000), coalesce((l->>'conclusive')::boolean, false), v_out,
          case when v_dec = 'ship' then a.winner else null end, l->'effect', (select h.demand_object_id from public.growth_hypotheses h where h.id = e.hypothesis_id))
  returning id into v_learn;

  if v_dec <> 'extend' then
    update public.growth_hypotheses set status = v_out, updated_at = now() where id = e.hypothesis_id;
    if e.status = 'running' then
      update public.growth_experiments set status = case when v_dec = 'stop' then 'stopped' else 'completed' end, ended_at = now(),
             stop_kind = case when v_dec = 'stop' then (case when v_out = 'refuted' then 'harm' else 'manual' end) else 'completed' end,
             stop_reason = case when v_dec = 'stop' then left(coalesce(v_reason, a.reasons->>0, 'stopped'), 2000) else null end, updated_at = now() where id = e.id;
    end if;
    -- Per-variant outcomes into the M18 outcomes table (its own rule: supports/refutes only at or above min_sample).
    for v in select * from jsonb_array_elements(e.variants) loop
      v_n := coalesce((a.counts->(v->>'key')->>'exposed')::int, 0);
      v_rate := case when v_n > 0 then coalesce((a.counts->(v->>'key')->>'converted')::numeric, 0) / v_n else 0 end;
      v_res := case when v_n < e.min_sample then 'inconclusive'
                    when v_out = 'supported' and v->>'key' = a.winner then 'supports'
                    when v_out = 'refuted' and not coalesce((v->>'isControl')::boolean, false) then 'refutes'
                    else 'inconclusive' end;
      insert into public.growth_experiment_outcomes (experiment_id, variant, metric, sample_size, metric_value, observed_on, result)
      values (e.id, v->>'key', e.primary_metric, v_n, v_rate, current_date, v_res) on conflict (experiment_id, variant, metric, observed_on) do nothing;
    end loop;
  end if;
  return public.experiments_idem_store('record_decision', p_key, v_hash,
    jsonb_build_object('decisionId', v_id, 'learningId', v_learn, 'hypothesisOutcome', v_out, 'growthDecisionId', v_growth, 'observationsCited', v_obs_ok));
end $$;

-- Retention: raw rows of experiments finished more than 395 days ago (snapshots keep the counts).
create or replace function public.experiments_api_purge(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_ev int; v_ex int;
begin
  with old_exp as (select id from public.growth_experiments where status in ('stopped', 'completed') and ended_at < now() - interval '395 days')
  delete from public.experiment_metric_events where experiment_id in (select id from old_exp);
  get diagnostics v_ev = row_count;
  with old_exp as (select id from public.growth_experiments where status in ('stopped', 'completed') and ended_at < now() - interval '395 days')
  delete from public.experiment_exposures where experiment_id in (select id from old_exp);
  get diagnostics v_ex = row_count;
  return jsonb_build_object('metricEventsDeleted', v_ev, 'exposuresDeleted', v_ex);
end $$;

create or replace function public.experiments_api_audit(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  insert into public.experiment_audit_log (verb, idem_key, outcome, http_status, request_hash, detail)
  values (left(public.experiments_need(p, 'verb'), 80), left(p->>'idem_key', 128), public.experiments_need(p, 'outcome'), (p->>'http_status')::int, left(p->>'request_hash', 64), coalesce(p->'detail', '{}'::jsonb))
  returning id into v_id;
  return jsonb_build_object('auditId', v_id);
end $$;

create or replace function public.experiments_api_rate_count(p jsonb) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object('count', count(*)) from public.experiment_audit_log
  where at > now() - make_interval(secs => least(greatest(coalesce((p->>'window_seconds')::int, 60), 1), 3600))
$$;
