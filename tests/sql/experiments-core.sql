-- Functional + invariants test for M28 experiments (0080-0084). Rolls back everything it creates.
-- Covers: refusal of incomplete experiments, deny-list and allow-list in SQL, the pre-registration gate on the older growth verb,
-- frozen definitions, layer exclusivity, exposure/metric idempotency, counts, analysis snapshots, decision hard rules,
-- the decision-log mirror with observation ids, append-only history, outcomes and the read models.
\set ON_ERROR_STOP on
begin;

create function pg_temp.base() returns jsonb language sql as $$
  select '{
    "key":"exp-cta-label","name":"CTA label","salt":"salt-abcdef12","surface":"copy.cta_label","unit":"anonymous",
    "layer":{"key":"layer-landing","start":0,"end":5000},
    "hypothesis":{"statement":"A benefit-led call to action label increases sign-up starts among new visitors.","prediction":{"direction":"increase","minEffect":0.01}},
    "population":{},
    "variants":[
      {"key":"control","label":"Start","weight":1,"isControl":true,"touches":[],"params":{},"a11y":{"keepsFocusIndicators":true,"keepsAccessibleLabels":true,"keepsKeyboardOrder":true,"keepsContrast":true},"privacy":{"collectsNewPersonalData":false},"changesTruth":false},
      {"key":"benefit","label":"Find my scholarship","weight":1,"isControl":false,"touches":["copy.cta_label"],"params":{"label":"Find my scholarship"},"a11y":{"keepsFocusIndicators":true,"keepsAccessibleLabels":true,"keepsKeyboardOrder":true,"keepsContrast":true},"privacy":{"collectsNewPersonalData":false},"changesTruth":false}
    ],
    "primaryMetric":{"key":"signup_started","description":"Started sign-up"},
    "secondaryMetrics":[],
    "guardrails":[{"key":"bounce_guard","kind":"product_clarity","metric":"bounced","description":"Bounce rate","maxAbsoluteHarm":0.02,"minExposurePerVariant":100}],
    "sample":{"minPerVariant":100,"plannedPerVariant":100,"minDurationDays":7,"maxDurationDays":28},
    "alpha":{"level":0.05,"spending":"none","maxLooks":1}
  }'::jsonb
$$;

-- Runs a statement and asserts it fails with a message containing `needle`.
create function pg_temp.refuses(stmt text, needle text) returns void language plpgsql as $$
declare msg text;
begin
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics msg = message_text;
    assert position(needle in msg) > 0, format('expected "%s" but got "%s" for %s', needle, msg, left(stmt, 120));
    return;
  end;
  raise exception 'expected refusal containing "%" but the statement succeeded: %', needle, left(stmt, 120);
end $$;

create function pg_temp.define(p_key text, d jsonb) returns jsonb language sql as $$
  select public.experiments_api_define(p_key, jsonb_build_object('definition', d))
$$;

do $$
declare
  r jsonb; exp uuid; exp2 uuid; b jsonb := pg_temp.base(); d jsonb; n int;
begin
  -- ── 1. refusal of incomplete / unsafe definitions (DB level) ──
  d := jsonb_set(b, '{hypothesis,statement}', '"too short"');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0001', d), 'missing_hypothesis');
  d := jsonb_set(b, '{guardrails}', '[]');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0002', d), 'missing_guardrail');
  d := jsonb_set(b, '{sample,minPerVariant}', '50');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0003', d), 'sample_too_small');
  d := jsonb_set(b, '{sample,minDurationDays}', '3');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0004', d), 'duration_too_short');
  d := jsonb_set(b, '{surface}', '"eligibility.check_copy"');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0005', d), 'denied_surface');
  d := jsonb_set(b, '{surface}', '"checkout.button"');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0006', d), 'surface_not_allowed');
  d := jsonb_set(b, '{variants,1,touches}', '["certificate.layout"]');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0007', d), 'denied_surface');
  d := jsonb_set(b, '{variants,1,params}', '{"nested":{"eligibility_override":true}}');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0008', d), 'denied_surface');
  d := jsonb_set(b, '{variants,1,a11y,keepsFocusIndicators}', 'false');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0009', d), 'variant_accessibility');
  d := jsonb_set(b, '{variants,1,changesTruth}', 'true');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0010', d), 'variant_truth');
  d := jsonb_set(b, '{variants,1,privacy,collectsNewPersonalData}', 'true');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0011', d), 'variant_privacy');
  d := jsonb_set(jsonb_set(b, '{surface}', '"pricing.presentation"'), '{variants,1,touches}', '["pricing.presentation"]');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0012', d), 'billing_opt_in_required');
  d := jsonb_set(b, '{surface}', '"reminder.timing"');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0013', d), 'missing_trust_guardrail');
  d := jsonb_set(b, '{variants,0,isControl}', 'false');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0014', d), 'variant_set');
  d := jsonb_set(b, '{hypothesis,prediction}', '{"direction":"sideways","minEffect":0.01}');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0015', d), 'missing_prediction');
  assert not exists (select 1 from public.growth_experiments where exp_key = 'exp-cta-label'), 'a refused definition left a row behind';
  assert not exists (select 1 from public.growth_hypotheses where hyp_key = 'exp:exp-cta-label'), 'a refused definition left a hypothesis behind';

  -- pricing presentation is allowed WITH the billing owner's recorded opt-in and a clarity guardrail
  d := jsonb_set(jsonb_set(jsonb_set(b, '{key}', '"exp-pricing-pres"'), '{surface}', '"pricing.presentation"'), '{variants,1,touches}', '["pricing.presentation"]');
  d := jsonb_set(d, '{billingOptIn}', '{"by":"billing-owner","reference":"BILL-1","at":"2026-10-25"}');
  r := pg_temp.define('key-def-0016', d);
  assert (r->>'startable')::boolean, 'pricing presentation with opt-in is definable';
  -- but price/entitlement are denied even then
  d := jsonb_set(d, '{variants,1,params}', '{"price_amount":5}');
  d := jsonb_set(d, '{key}', '"exp-pricing-amount"');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-0017', d), 'denied_surface');

  -- ── 2. define, replay, conflicts ──
  r := pg_temp.define('key-def-1000', b);
  exp := (r->>'experimentId')::uuid;
  assert r->>'status' = 'planned', 'defined as planned';
  assert (pg_temp.define('key-def-1000', b)->>'replayed')::boolean, 'same key replays';
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-1001', b), 'experiments:exp_key_taken');
  perform pg_temp.refuses(format('select pg_temp.define(%L, %L::jsonb)', 'key-def-1000', jsonb_set(b, '{name}', '"other"')), 'experiments:idempotency_key_reused');
  assert (select hypothesis_id is not null and status = 'planned' and preregistered_at is null from public.growth_experiments where id = exp), 'draft state';

  -- ── 3. the older growth verb cannot start an experiment that is not pre-registered ──
  perform pg_temp.refuses(format($q$select public.growth_api_record_experiment('key-leg-0001', jsonb_build_object('exp_key','exp-cta-label','hypothesis_id',%L,'name','x','variants','["a","b"]'::jsonb,'primary_metric','m','status','running'))$q$,
         (select hypothesis_id from public.growth_experiments where id = exp)), 'experiments:not_preregistered');
  perform pg_temp.refuses(format('update public.growth_experiments set status = ''running'' where id = %L', exp), 'experiments:not_preregistered');
  perform pg_temp.refuses(format('update public.growth_experiments set status = ''completed'' where id = %L', exp), 'experiments:not_preregistered');
  perform pg_temp.refuses(format('update public.growth_experiments set started_at = now() where id = %L', exp), 'experiments:not_preregistered');
  -- a legacy-style row (strings as variants, no pre-registration) can still be planned, as before
  perform public.growth_api_record_experiment('key-leg-0002', jsonb_build_object('exp_key','legacy-planned','hypothesis_id',(select hypothesis_id from public.growth_experiments where id = exp),'name','legacy','variants','["a","b"]'::jsonb,'primary_metric','m'));
  perform pg_temp.refuses(format('select public.experiments_api_start(%L, %L::jsonb)', 'key-sta-0099', jsonb_build_object('experiment_id', (select id from public.growth_experiments where exp_key = 'legacy-planned'))), 'experiments:prereg_incomplete');

  -- ── 4. start: pre-registers, hashes, freezes ──
  r := public.experiments_api_start('key-sta-0001', jsonb_build_object('experiment_id', exp));
  assert r->>'status' = 'running' and length(r->>'definitionHash') = 64, 'started with a definition hash';
  assert (public.experiments_api_start('key-sta-0001', jsonb_build_object('experiment_id', exp))->>'replayed')::boolean, 'start replays';
  perform pg_temp.refuses(format('select public.experiments_api_start(%L, %L::jsonb)', 'key-sta-0002', jsonb_build_object('experiment_id', exp)), 'experiments:bad_transition');
  perform pg_temp.refuses(format('update public.growth_experiments set primary_metric = ''other_metric'' where id = %L', exp), 'experiments:frozen');
  perform pg_temp.refuses(format('update public.growth_experiments set variants = ''[]''::jsonb where id = %L', exp), 'experiments:frozen');
  perform pg_temp.refuses(format('update public.growth_experiments set guardrails = ''[]''::jsonb where id = %L', exp), 'experiments:frozen');
  perform pg_temp.refuses(format('update public.growth_experiments set min_sample = 1 where id = %L', exp), 'experiments:frozen');
  perform pg_temp.refuses(format('update public.growth_experiments set layer_end = 9000 where id = %L', exp), 'experiments:frozen');
  perform pg_temp.refuses(format('update public.growth_experiments set definition = ''{}''::jsonb where id = %L', exp), 'experiments:frozen');

  -- ── 5. layer exclusivity ──
  d := jsonb_set(jsonb_set(b, '{key}', '"exp-overlap"'), '{layer,start}', '4000');   -- 4000..5000 overlaps 0..5000
  r := pg_temp.define('key-def-2000', jsonb_set(d, '{salt}', '"salt-overlap1"'));
  exp2 := (r->>'experimentId')::uuid;
  perform pg_temp.refuses(format('select public.experiments_api_start(%L, %L::jsonb)', 'key-sta-2000', jsonb_build_object('experiment_id', exp2)), 'experiments:layer_overlap');
  d := jsonb_set(jsonb_set(jsonb_set(b, '{key}', '"exp-disjoint"'), '{layer,start}', '5000'), '{layer,end}', '10000');
  r := pg_temp.define('key-def-2001', jsonb_set(d, '{salt}', '"salt-disjoint"'));
  perform public.experiments_api_start('key-sta-2001', jsonb_build_object('experiment_id', (r->>'experimentId')::uuid));
  assert (select count(*) from public.growth_experiments where status = 'running' and layer_key = 'layer-landing') = 2, 'a disjoint range may run in the same layer';
  assert jsonb_array_length(public.experiments_api_running_config('{}')->'experiments') = 2, 'running config lists both';
  assert not (public.experiments_api_running_config('{}')::text ~ 'guardrail|statement|hypothesis'), 'running config exposes nothing about guardrails or hypotheses';

  -- ── 6. exposures and metrics ──
  r := public.experiments_api_log_exposure(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'variant','control'));
  assert (r->>'logged')::boolean, 'exposure logged';
  r := public.experiments_api_log_exposure(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'variant','control'));
  assert not (r->>'logged')::boolean and r->>'reason' = 'already_exposed', 'exposure is idempotent';
  r := public.experiments_api_log_exposure(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'variant','benefit'));
  assert not (r->>'logged')::boolean, 'a second exposure never changes the first variant';
  assert (select variant from public.experiment_exposures where subject_hash = repeat('a',64)) = 'control', 'sticky: first variant kept';
  perform pg_temp.refuses(format('select public.experiments_api_log_exposure(%L::jsonb)', jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('b',64),'variant','sneaky')), 'experiments:unknown_variant');
  perform pg_temp.refuses(format('insert into public.experiment_exposures (experiment_id, subject_hash, variant) values (%L, %L, %L)', exp, 'not-a-hash', 'control'), 'check');
  r := public.experiments_api_log_exposure(jsonb_build_object('exp_key','legacy-planned','subject_hash',repeat('c',64),'variant','a'));
  assert r->>'reason' = 'not_running' and not (r->>'logged')::boolean, 'no exposures for a planned experiment';
  r := public.experiments_api_record_metric(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('d',64),'metric','signup_started'));
  assert r->>'reason' = 'not_exposed', 'a metric for a never-exposed subject is not stored';
  perform pg_temp.refuses(format('select public.experiments_api_record_metric(%L::jsonb)', jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'metric','eligible_for_award')), 'experiments:undeclared_metric');
  r := public.experiments_api_record_metric(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'metric','signup_started'));
  assert (r->>'recorded')::boolean, 'metric recorded for an exposed subject';
  r := public.experiments_api_record_metric(jsonb_build_object('exp_key','exp-cta-label','subject_hash',repeat('a',64),'metric','signup_started'));
  assert not (r->>'recorded')::boolean, 'metric idempotent per subject';
  r := public.experiments_api_counts(jsonb_build_object('experiment_id', exp));
  assert (r->'variants'->'control'->>'exposed')::int = 1 and (r->'variants'->'control'->'metrics'->>'signup_started')::int = 1, 'counts reflect one converted control unit';
  assert (r->'variants'->'benefit'->>'exposed')::int = 0, 'benefit has no exposures yet';
  assert r->'variants'->'control'->'metrics' ? 'bounced', 'guardrail metrics are counted too';
end $$;

-- ── 7. analyses, decisions, the ship path, the decision-log mirror ──
do $$
declare
  exp uuid := (select id from public.growth_experiments where exp_key = 'exp-cta-label'); hash text; r jsonb; an uuid; an_block uuid; an_ship uuid; obs uuid; obj uuid; sig uuid; i int; dec jsonb; gd uuid;
  counts_ok jsonb; n int;
begin
  hash := (select definition_hash from public.growth_experiments where id = exp);
  counts_ok := '{"control":{"exposed":1,"converted":1},"benefit":{"exposed":0,"converted":0}}';
  -- stale definition hash and inflated counts are refused
  perform pg_temp.refuses(format('select public.experiments_api_save_analysis(%L, %L::jsonb)', 'key-an-0001', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash','deadbeef','recommendation','extend','counts',counts_ok)), 'experiments:definition_changed');
  perform pg_temp.refuses(format('select public.experiments_api_save_analysis(%L, %L::jsonb)', 'key-an-0002', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','extend','counts','{"control":{"exposed":900,"converted":1},"benefit":{"exposed":0,"converted":0}}'::jsonb)), 'experiments:counts_exceed_observed');
  -- a ship snapshot below the minimum sample or duration is refused no matter what the caller computed
  perform pg_temp.refuses(format('select public.experiments_api_save_analysis(%L, %L::jsonb)', 'key-an-0003', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','ship','winner','benefit','counts',counts_ok)), 'experiments:ship_below_minimum');
  perform pg_temp.refuses(format('select public.experiments_api_save_analysis(%L, %L::jsonb)', 'key-an-0004', jsonb_build_object('experiment_id',exp,'as_of',now()+interval '30 days','definition_hash',hash,'recommendation','ship','winner','control','counts',counts_ok)), 'experiments:ship_needs_winner');
  -- an interim extend snapshot
  r := public.experiments_api_save_analysis('key-an-0005', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','extend','is_interim',true,'information_fraction',0.01,
        'reason_codes','["below_min_sample"]'::jsonb,'reasons','["Below the minimum"]'::jsonb,'counts',counts_ok,'result','{}'::jsonb));
  an := (r->>'analysisId')::uuid;
  assert (select previous from (select (public.experiments_api_get(jsonb_build_object('experiment_id',exp))->>'previousInformationFraction')::numeric as previous) s) = 0.01, 'previous information fraction is reported for alpha spending';
  -- decisions: ship against an extend recommendation is impossible; overriding needs a written reason
  perform pg_temp.refuses(format('select public.experiments_api_record_decision(%L, %L::jsonb)', 'key-dec-0001', jsonb_build_object('experiment_id',exp,'analysis_id',an,'decision','ship','learning','{"kind":"adopt_variant","statement":"x","conclusive":true}'::jsonb)), 'experiments:ship_not_supported');
  perform pg_temp.refuses(format('select public.experiments_api_record_decision(%L, %L::jsonb)', 'key-dec-0002', jsonb_build_object('experiment_id',exp,'analysis_id',an,'decision','stop','learning','{"kind":"no_conclusion","statement":"x","conclusive":false}'::jsonb)), 'experiments:override_reason_required');
  perform pg_temp.refuses(format('select public.experiments_api_record_decision(%L, %L::jsonb)', 'key-dec-0003', jsonb_build_object('experiment_id',exp,'analysis_id',an,'decision','extend','observation_ids',jsonb_build_array(gen_random_uuid()),'learning','{"kind":"needs_more_data","statement":"x","conclusive":false}'::jsonb)), 'experiments:foreign_observation');
  r := public.experiments_api_record_decision('key-dec-0004', jsonb_build_object('experiment_id',exp,'analysis_id',an,'decision','extend','learning','{"kind":"needs_more_data","statement":"Needs more data.","conclusive":false,"area":"conversion","surface":"copy.cta_label"}'::jsonb));
  assert r->>'hypothesisOutcome' = 'inconclusive' and r->>'growthDecisionId' is null, 'extend leaves the hypothesis inconclusive and needs no growth decision';
  assert (select status from public.growth_experiments where id = exp) = 'running', 'extend keeps it running';
  assert (select h.status from public.growth_hypotheses h join public.growth_experiments e on e.hypothesis_id = h.id where e.id = exp) = 'open', 'extend does not touch the hypothesis status';
  perform pg_temp.refuses(format('select public.experiments_api_record_decision(%L, %L::jsonb)', 'key-dec-0005', jsonb_build_object('experiment_id',exp,'analysis_id',an,'decision','extend','learning','{"kind":"needs_more_data","statement":"Needs more data.","conclusive":false}'::jsonb)), 'experiments:decision_already_recorded');

  -- ── ship path: backdate the start (guard temporarily off, in this transaction only), add real exposures and conversions ──
  alter table public.growth_experiments disable trigger growth_experiments_guard;
  update public.growth_experiments set started_at = now() - interval '10 days' where id = exp;
  alter table public.growth_experiments enable trigger growth_experiments_guard;
  for i in 1..200 loop
    insert into public.experiment_exposures (experiment_id, subject_hash, variant) values (exp, encode(sha256(convert_to('s' || i, 'UTF8')), 'hex'), case when i % 2 = 0 then 'control' else 'benefit' end) on conflict do nothing;
  end loop;
  insert into public.experiment_metric_events (experiment_id, subject_hash, metric)
    select exp, subject_hash, 'signup_started' from public.experiment_exposures where experiment_id = exp and variant = 'benefit' and (('x' || substr(subject_hash, 1, 4))::bit(16)::int % 100) < 40 on conflict do nothing;
  insert into public.experiment_metric_events (experiment_id, subject_hash, metric)
    select exp, subject_hash, 'signup_started' from public.experiment_exposures where experiment_id = exp and variant = 'control' and (('x' || substr(subject_hash, 1, 4))::bit(16)::int % 100) < 10 on conflict do nothing;
  dec := public.experiments_api_counts(jsonb_build_object('experiment_id', exp));
  assert (dec->'variants'->'benefit'->>'exposed')::int >= 100 and (dec->'variants'->'control'->>'exposed')::int >= 100, 'at least 100 exposures per variant';
  counts_ok := jsonb_build_object('control', jsonb_build_object('exposed', (dec->'variants'->'control'->>'exposed')::int, 'converted', (dec->'variants'->'control'->'metrics'->>'signup_started')::int),
                                  'benefit', jsonb_build_object('exposed', (dec->'variants'->'benefit'->>'exposed')::int, 'converted', (dec->'variants'->'benefit'->'metrics'->>'signup_started')::int));
  -- a blocking (guardrail) snapshot may only be stopped, never shipped
  r := public.experiments_api_save_analysis('key-an-0006', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','stop','blocking',true,
        'reason_codes','["guardrail_breached"]'::jsonb,'reasons','["Guardrail bounce_guard breached"]'::jsonb,'counts',counts_ok,'result','{}'::jsonb));
  an_block := (r->>'analysisId')::uuid;
  assert not (r->>'stopped')::boolean, 'no stop requested, so it keeps running';
  perform pg_temp.refuses(format('select public.experiments_api_record_decision(%L, %L::jsonb)', 'key-dec-0006', jsonb_build_object('experiment_id',exp,'analysis_id',an_block,'decision','inconclusive','override_reason','trying to avoid the stop that is required','learning','{"kind":"no_conclusion","statement":"x","conclusive":false}'::jsonb)), 'experiments:blocking_requires_stop');
  -- a real winner snapshot
  r := public.experiments_api_save_analysis('key-an-0007', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','ship','winner','benefit','information_fraction',1,
        'reason_codes','["significant_win"]'::jsonb,'reasons','["Significant improvement"]'::jsonb,'counts',counts_ok,'result','{"note":"fixture"}'::jsonb));
  an_ship := (r->>'analysisId')::uuid;
  -- cited observation (real growth demand evidence)
  obj := (public.growth_api_upsert_demand_object('key-do-9001', '{"dedupe_key":"cta-demand|-|-|-|-","intent":"cta label demand"}')->>'demandObjectId')::uuid;
  obs := (public.growth_api_record_observation('key-ob-9001', jsonb_build_object('demand_object_id', obj, 'obs_key', 'cta-obs', 'metric', 'views', 'value', 40, 'distinct_users', 40, 'observed_on', '2026-01-01', 'source_slug', 'internal.analytics'))->>'observationId')::uuid;
  assert obs is not null, 'fixture observation exists';
  r := public.experiments_api_record_decision('key-dec-0007', jsonb_build_object('experiment_id',exp,'analysis_id',an_ship,'decision','ship','observation_ids',jsonb_build_array(obs),'decided_by','operator:test',
        'learning', jsonb_build_object('kind','adopt_variant','statement','Benefit label won.','conclusive',true,'area','conversion','surface','copy.cta_label','effect','{"diff":0.3}'::jsonb)));
  assert r->>'hypothesisOutcome' = 'supported', 'ship supports the hypothesis';
  gd := (r->>'growthDecisionId')::uuid;
  assert gd is not null and (select kind from public.growth_decisions where id = gd) = 'experiment', 'mirrored into the growth decision log';
  assert exists (select 1 from public.growth_decision_evidence where decision_id = gd and observation_id = obs), 'the decision log cites the observation id';
  assert exists (select 1 from public.experiment_decision_observations where observation_id = obs), 'experiment decision cites the observation id';
  assert (select status from public.growth_experiments where id = exp) = 'completed', 'ship completes the experiment';
  assert (select h.status from public.growth_hypotheses h join public.growth_experiments e on e.hypothesis_id = h.id where e.id = exp) = 'supported', 'hypothesis supported';
  assert (select result from public.growth_experiment_outcomes where experiment_id = exp and variant = 'benefit') = 'supports', 'winner outcome recorded as supports (sample >= min)';
  assert (select result from public.growth_experiment_outcomes where experiment_id = exp and variant = 'control') = 'inconclusive', 'control outcome never "supports"';
  assert (select winner from public.experiment_learnings where experiment_id = exp and kind = 'adopt_variant') = 'benefit', 'learning artifact names the winner';
  -- terminal and append-only
  perform pg_temp.refuses(format('update public.growth_experiments set status = ''running'' where id = %L', exp), 'experiments:terminal_status');
  perform pg_temp.refuses(format('select public.experiments_api_stop(%L, %L::jsonb)', 'key-stop-0099', jsonb_build_object('experiment_id',exp,'reason','late stop request')), 'experiments:bad_transition');
  perform pg_temp.refuses('update public.experiment_decisions set decision = ''stop''', 'append-only');
  perform pg_temp.refuses('delete from public.experiment_analyses', 'append-only');
  perform pg_temp.refuses('update public.experiment_learnings set conclusive = false', 'append-only');
  perform pg_temp.refuses('delete from public.experiment_decision_observations', 'append-only');
  perform pg_temp.refuses(format('update public.experiment_exposures set variant = ''control'' where experiment_id = %L', exp), 'append-only');
  -- the learning check constraints refuse a conclusive "no conclusion"
  perform pg_temp.refuses(format('insert into public.experiment_learnings (experiment_id, decision_id, surface, kind, statement, conclusive, hypothesis_outcome) select experiment_id, id, ''x'', ''no_conclusion'', ''x'', true, ''inconclusive'' from public.experiment_decisions where experiment_id = %L limit 1', exp), 'violates');

  -- ── read models ──
  r := public.experiments_api_list('{}');
  n := jsonb_array_length(r->'experiments');
  assert n >= 4, 'list shows experiments';
  dec := (select e from jsonb_array_elements(r->'experiments') e where e->>'key' = 'exp-cta-label');
  assert dec->'hypothesis'->>'status' = 'supported' and dec->>'area' = 'conversion', 'list carries hypothesis status and derived area';
  assert jsonb_array_length(dec->'guardrails') = 1 and jsonb_array_length(dec->'decisions') = 2 and jsonb_array_length(dec->'outcomes') = 2, 'list carries guardrails, decisions and outcomes';
  assert (dec->'latestAnalysis'->>'recommendation') = 'ship', 'list carries the latest analysis';
  assert jsonb_array_length((select d2->'observationIds' from jsonb_array_elements(dec->'decisions') d2 where d2->>'decision' = 'ship')) = 1, 'list shows observation ids on the decision';
  r := public.experiments_api_learned('{}');
  assert jsonb_array_length(r->'learnings') = 2 and (r->'learnings'->0->>'conclusive')::boolean, 'learned read model has the conclusive artifact first';
  assert (r->'learnings'->0->>'demandObjectId') is null, 'no demand object was linked to this hypothesis, and none is invented';
  r := public.experiments_api_learned('{"area":"search"}');
  assert jsonb_array_length(r->'learnings') = 0, 'area filter returns nothing for an area without experiments';
end $$;

-- ── 8. automatic stop through a snapshot, manual stop, SRM stop kind ──
do $$
declare exp uuid; hash text; r jsonb; b jsonb := pg_temp.base(); d jsonb;
begin
  d := jsonb_set(jsonb_set(jsonb_set(b, '{key}', '"exp-guard-stop"'), '{layer,key}', '"layer-other"'), '{salt}', '"salt-guard-stop"');
  exp := (pg_temp.define('key-def-3000', d)->>'experimentId')::uuid;
  perform public.experiments_api_start('key-sta-3000', jsonb_build_object('experiment_id', exp));
  hash := (select definition_hash from public.growth_experiments where id = exp);
  r := public.experiments_api_save_analysis('key-an-3000', jsonb_build_object('experiment_id',exp,'as_of',now(),'definition_hash',hash,'recommendation','stop','blocking',true,
        'reason_codes','["guardrail_breached"]'::jsonb,'reasons','["Guardrail bounce_guard breached: benefit is 3.00 pp worse than control"]'::jsonb,'counts','{"control":{"exposed":0,"converted":0},"benefit":{"exposed":0,"converted":0}}'::jsonb,
        'stop','{"kind":"guardrail"}'::jsonb));
  assert (r->>'stopped')::boolean, 'the snapshot stopped the experiment';
  assert (select status || ':' || stop_kind from public.growth_experiments where id = exp) = 'stopped:guardrail', 'stopped with the guardrail kind';
  assert (select ended_at is not null and stop_reason like 'Guardrail%' from public.growth_experiments where id = exp), 'stop reason recorded';
  r := public.experiments_api_log_exposure(jsonb_build_object('exp_key','exp-guard-stop','subject_hash',repeat('e',64),'variant','control'));
  assert r->>'reason' = 'not_running', 'no exposures after a stop';
  perform pg_temp.refuses(format('select public.experiments_api_start(%L, %L::jsonb)', 'key-sta-3001', jsonb_build_object('experiment_id', exp)), 'experiments:bad_transition');
  -- the stopped experiment can be decided only as stop
  r := public.experiments_api_record_decision('key-dec-3000', jsonb_build_object('experiment_id',exp,'analysis_id',(select id from public.experiment_analyses where experiment_id = exp limit 1),'decision','stop',
        'learning','{"kind":"guardrail_stop","statement":"Stopped on guardrail.","conclusive":false,"area":"conversion","surface":"copy.cta_label"}'::jsonb));
  assert r->>'hypothesisOutcome' = 'inconclusive', 'a guardrail stop never refutes the hypothesis';

  -- manual stop of a second experiment
  d := jsonb_set(jsonb_set(jsonb_set(b, '{key}', '"exp-manual-stop"'), '{layer,key}', '"layer-manual"'), '{salt}', '"salt-manual-stop"');
  exp := (pg_temp.define('key-def-3100', d)->>'experimentId')::uuid;
  perform public.experiments_api_start('key-sta-3100', jsonb_build_object('experiment_id', exp));
  perform pg_temp.refuses(format('select public.experiments_api_stop(%L, %L::jsonb)', 'key-stop-3100', jsonb_build_object('experiment_id', exp)), 'experiments:missing_reason');
  r := public.experiments_api_stop('key-stop-3100', jsonb_build_object('experiment_id', exp, 'reason', 'operator paused the test'));
  assert r->>'status' = 'stopped' and (public.experiments_api_stop('key-stop-3100', jsonb_build_object('experiment_id', exp, 'reason', 'operator paused the test'))->>'replayed')::boolean, 'manual stop is idempotent';
end $$;

-- ── 9. audit, rate count, purge ──
do $$
declare r jsonb;
begin
  perform public.experiments_api_audit('{"verb":"define","outcome":"ok","http_status":200}');
  assert (public.experiments_api_rate_count('{"window_seconds":60}')->>'count')::int >= 1, 'rate counter sees audit rows';
  perform pg_temp.refuses('update public.experiment_audit_log set verb = ''x''', 'append-only');
  perform pg_temp.refuses('delete from public.experiment_audit_log', 'append-only');
  r := public.experiments_api_purge('{}');
  assert (r->>'exposuresDeleted')::int = 0, 'recent experiments are not purged';
end $$;

rollback;
