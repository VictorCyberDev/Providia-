-- M30 growth acceptance on a real (rehearsal) database: the whole chain, in one transaction, rolled back at the end.
--   Signal -> Demand Object -> Observations -> Score -> Decision (with supporting observation ids) -> Authority Asset
--   -> Providia Today edition -> Distribution (idempotent enqueue, one claim per job, send, failure, retry, dead letter)
--   -> Result recorded -> Measurement and Learning (experiment guardrail stop, decision cites the same observation ids).
-- Every refusal asserted here is enforced BY THE DATABASE (constraints, triggers, security definer functions), not by application code.
-- The TypeScript twin (pure domain code, in-memory queue, fake sender) is tests/unit/m30-growth.spec.ts.
\set ON_ERROR_STOP on
begin;

create function pg_temp.refuses(stmt text, needle text) returns void language plpgsql as $$
declare msg text;
begin
  begin
    execute stmt;
  exception when others then
    get stacked diagnostics msg = message_text;
    assert position(needle in msg) > 0, format('expected "%s" but got "%s" for %s', needle, msg, left(stmt, 140));
    return;
  end;
  raise exception 'expected refusal containing "%" but the statement succeeded: %', needle, left(stmt, 140);
end $$;

do $$
declare
  run_id uuid; r jsonb; r2 jsonb; sig uuid; obj uuid; obs1 uuid; obs2 uuid; dec uuid; dec_hold uuid; ex jsonb;
  asset uuid; ver uuid; ver2 uuid; n int; claimed jsonb; j_web uuid; j_social uuid; j_tg uuid; msg text;
  good jsonb; e uuid; hash text; an uuid; cnt jsonb; d jsonb;
begin
  -- ════════════ 1. a scheduled run, resumable by its key ════════════
  r := public.growth_api_start_run('m30-run-0001', '{"run_key":"daily.2026-10-26","kind":"daily","plan":["read_state","sense","score","decide","create","distribute","learn"]}');
  run_id := (r->'run'->>'id')::uuid;
  assert r->>'nextStep' = 'read_state', 'the run starts at its first step';

  -- ════════════ 2. SIGNAL: connected source only, k-anonymous, idempotent ════════════
  r := public.growth_api_record_signal('m30-sig-0001', jsonb_build_object('source_slug', 'internal.analytics', 'kind', 'event_count', 'signal_key', 'm30:search:ai-agent-engineer:2026-10-25',
        'occurred_on', '2026-10-25', 'value', 42, 'distinct_users', 17, 'user_derived', true, 'dims', '{"name":"search"}'::jsonb, 'market', '{"country":"ng"}'::jsonb, 'run_id', run_id));
  sig := (r->>'signalId')::uuid;
  assert sig is not null and (r->>'created')::boolean, 'a signal from 17 users is stored';
  assert (public.growth_api_record_signal('m30-sig-0001', jsonb_build_object('source_slug', 'internal.analytics', 'kind', 'event_count', 'signal_key', 'm30:search:ai-agent-engineer:2026-10-25', 'occurred_on', '2026-10-25', 'value', 42, 'distinct_users', 17, 'user_derived', true, 'dims', '{"name":"search"}'::jsonb, 'market', '{"country":"ng"}'::jsonb, 'run_id', run_id))->>'replayed')::boolean, 'the same idempotency key replays the stored answer';
  r2 := public.growth_api_record_signal('m30-sig-0002', jsonb_build_object('source_slug', 'internal.analytics', 'kind', 'event_count', 'signal_key', 'm30:search:ai-agent-engineer:2026-10-25', 'occurred_on', '2026-10-25', 'value', 42, 'distinct_users', 17, 'user_derived', true));
  assert (r2->>'signalId')::uuid = sig and not (r2->>'created')::boolean, 'a new key for the same signal_key is not a second signal';
  r := public.growth_api_record_signal('m30-sig-0003', jsonb_build_object('source_slug', 'internal.analytics', 'kind', 'event_count', 'signal_key', 'm30:tiny', 'occurred_on', '2026-10-25', 'value', 3, 'distinct_users', 4, 'user_derived', true));
  assert (r->>'suppressed')::boolean and not exists (select 1 from public.growth_signals where signal_key = 'm30:tiny'), 'a cell of 4 users is suppressed and never stored';
  perform pg_temp.refuses($q$insert into public.growth_signals (source_id, signal_key, kind, occurred_on, value, distinct_users, user_derived) select id, 'm30:direct', 'x_kind', current_date, 1, 4, true from public.growth_sources limit 1$q$, 'growth_signals');
  perform pg_temp.refuses($q$select public.growth_api_record_signal('m30-sig-0004', '{"source_slug":"external.search_console","kind":"search_volume","signal_key":"m30:sc","occurred_on":"2026-10-25","value":100}'::jsonb)$q$, 'growth:source_not_connected');

  -- ════════════ 3. DEMAND OBJECT: normalised, deduplicated ════════════
  r := public.growth_api_upsert_demand_object('m30-do-0001', '{"dedupe_key":"ai agent engineer|student|unknown|discover|-","intent":"ai agent engineer","audience":"student","lifecycle_stage":"discover"}');
  obj := (r->>'demandObjectId')::uuid;
  assert (r->>'created')::boolean, 'demand object created';
  r2 := public.growth_api_upsert_demand_object('m30-do-0002', '{"dedupe_key":"ai agent engineer|student|unknown|discover|-","intent":"ai agent engineer"}');
  assert (r2->>'demandObjectId')::uuid = obj and not (r2->>'created')::boolean, 'the same demand dedupes to the same object';

  -- ════════════ 4. OBSERVATIONS and an explainable SCORE ════════════
  obs1 := (public.growth_api_record_observation('m30-ob-0001', jsonb_build_object('demand_object_id', obj, 'signal_id', sig, 'obs_key', 'sig:' || sig, 'metric', 'searches', 'value', 42, 'observed_on', '2026-10-25'))->>'observationId')::uuid;
  assert (select distinct_users from public.growth_demand_observations where id = obs1) = 17, 'an observation inherits the signal''s user count';
  obs2 := (public.growth_api_record_observation('m30-ob-0002', jsonb_build_object('demand_object_id', obj, 'obs_key', 'saves:2026-10-25', 'metric', 'saves', 'value', 9, 'distinct_users', 9, 'observed_on', '2026-10-25', 'source_slug', 'internal.analytics'))->>'observationId')::uuid;
  assert (public.growth_api_record_observation('m30-ob-0003', jsonb_build_object('demand_object_id', obj, 'obs_key', 'tiny', 'metric', 'searches', 'value', 2, 'distinct_users', 2, 'observed_on', '2026-10-25', 'source_slug', 'internal.analytics'))->>'suppressed')::boolean, 'an observation under k is suppressed';
  perform pg_temp.refuses(format($q$select public.growth_api_set_score('m30-sc-0001', jsonb_build_object('demand_object_id', %L, 'score', 10, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids',jsonb_build_array(%L))))))$q$, obj, obs1), 'growth:score_mismatch');
  perform pg_temp.refuses(format($q$select public.growth_api_set_score('m30-sc-0002', jsonb_build_object('demand_object_id', %L, 'score', 4, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids',jsonb_build_array(gen_random_uuid()))))))$q$, obj), 'growth:foreign_observation');
  perform pg_temp.refuses(format($q$select public.growth_api_set_score('m30-sc-0003', jsonb_build_object('demand_object_id', %L, 'score', 4, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids','[]'::jsonb)))))$q$, obj), 'growth:untraceable_term');
  r := public.growth_api_set_score('m30-sc-0004', jsonb_build_object('demand_object_id', obj, 'score', 6.5, 'breakdown', jsonb_build_object('terms', jsonb_build_array(
        jsonb_build_object('name', 'volume:searches', 'points', 4.5, 'observation_ids', jsonb_build_array(obs1)), jsonb_build_object('name', 'volume:saves', 'points', 2, 'observation_ids', jsonb_build_array(obs2))))));
  assert (select priority_score from public.growth_demand_objects where id = obj) = 6.5, 'a score whose terms sum to it and cite its own observations is stored';

  -- ════════════ 5. DECISION with the observation ids that support it ════════════
  r := public.growth_api_record_decision('m30-dc-0001', jsonb_build_object('run_id', run_id, 'kind', 'create_content', 'subject_type', 'demand_object', 'subject_id', obj::text,
        'summary', 'Create a career-question page for AI Agent Engineer', 'rationale', 'People search for this role (17 users) and save related listings (9 users). Providia can answer from its authored framework.',
        'observation_ids', jsonb_build_array(obs1, obs2)));
  dec := (r->>'decisionId')::uuid;
  assert (r->>'evidenceCount')::int = 2, 'the decision cites both observations';
  perform pg_temp.refuses($q$select public.growth_api_record_decision('m30-dc-0002', '{"kind":"create_content","subject_type":"demand_object","summary":"No evidence at all","rationale":"Because I feel like it."}'::jsonb)$q$, 'growth:decision_requires_evidence');
  perform pg_temp.refuses($q$select public.growth_api_record_decision('m30-dc-0003', '{"kind":"hold","subject_type":"other","summary":"Hold without a reason","rationale":"x"}'::jsonb)$q$, 'growth:decision_requires_evidence');
  r := public.growth_api_record_decision('m30-dc-0004', '{"kind":"hold","subject_type":"other","summary":"Hold: nothing to act on","rationale":"Nothing met the bar.","no_evidence_reason":"No demand cell reached five users today."}'::jsonb);
  dec_hold := (r->>'decisionId')::uuid;
  ex := public.growth_api_explain_decision(jsonb_build_object('decision_id', dec));
  assert jsonb_array_length(ex->'evidence') = 2 and (ex->'demandObjects'->0->>'id')::uuid = obj, 'explain_decision returns the chain back to the demand object';
  assert (select count(*) from jsonb_array_elements(ex->'evidence') evd where evd->'observation'->>'id' in (obs1::text, obs2::text) and evd->'signal' is not null) >= 1, 'and to the signal behind an observation';
  perform pg_temp.refuses(format('update public.growth_decisions set summary = ''rewritten'' where id = %L', dec), 'append-only');
  perform pg_temp.refuses(format('delete from public.growth_decision_evidence where decision_id = %L', dec), 'append-only');

  -- ════════════ 6. AUTHORITY ASSET: persisted only with traced claims and a grounding source ════════════
  good := jsonb_build_object(
    'slug', 'career-question-ai-agent-engineer', 'kind', 'newsroom_item', 'title', 'Career question: what does an AI Agent Engineer need?', 'summary', 's', 'body', 'b',
    'entity_key', 'role:ai-agent-engineer', 'topic_key', 'career_question', 'franchise', 'career_question', 'edition_date', '2026-10-26', 'content_hash', repeat('a', 64),
    'blocks', '[{"id":"cq-skills","type":"skill_map"}]'::jsonb,
    'claims', '[{"id":"headline","text":"AI Agent Engineer","traces":["career:role:ai-agent-engineer"]}]'::jsonb,
    'fact_refs', '[{"ref":"career:role:ai-agent-engineer","kind":"career_framework","fingerprint":"0123456789abcdef","checked_at":"2026-10-20"}]'::jsonb,
    'sources', '[{"source_type":"internal_page","ref":"/careers/ai-agent-engineer"}]'::jsonb);
  perform pg_temp.refuses(format('select public.authority_persist_asset(%L::jsonb)', jsonb_set(good, '{claims}', '[{"id":"headline","text":"unsourced claim","traces":[]}]'::jsonb)), 'authority:untraced_claim');
  perform pg_temp.refuses(format('select public.authority_persist_asset(%L::jsonb)', jsonb_set(good, '{sources}', '[{"source_type":"growth_signal","ref":"demand"}]'::jsonb)), 'authority:unsourced_content');
  perform pg_temp.refuses(format('select public.authority_persist_asset(%L::jsonb)', jsonb_set(good, '{claims}', '[{"id":"headline","text":"t","traces":["fact:not-declared"]}]'::jsonb)), 'authority:trace_to_unknown_ref');
  assert not exists (select 1 from public.growth_content_assets where slug = good->>'slug'), 'a refused call leaves no asset behind (a demand signal alone never grounds content)';
  r := public.authority_persist_asset(good);
  assert r->>'action' = 'created' and (r->>'version')::int = 1, 'created: ' || r::text;
  asset := (r->>'assetId')::uuid; ver := (r->>'versionId')::uuid;
  assert public.authority_persist_asset(good)->>'action' = 'noop', 'identical content is a no-op: the planner never churns a page';
  r := public.authority_persist_asset(jsonb_set(good, '{content_hash}', to_jsonb(repeat('b', 64))));
  assert r->>'action' = 'updated' and (r->>'version')::int = 2, 'changed content is an update of the SAME asset';
  ver2 := (r->>'versionId')::uuid;
  assert (select count(*) from public.growth_content_assets where entity_key = 'role:ai-agent-engineer' and topic_key = 'career_question') = 1, 'one canonical asset per (entity, topic)';
  perform pg_temp.refuses($q$insert into public.growth_content_assets (slug, kind, title, entity_key, topic_key) values ('dup-career-question', 'newsroom_item', 't', 'role:ai-agent-engineer', 'career_question')$q$, 'authority_canonical_asset');
  -- the decision and demand object that motivated the asset are linked to it, and the links are real foreign keys
  update public.growth_content_assets set demand_object_id = obj, decision_id = dec where id = asset;
  assert (select decision_id from public.growth_content_assets where id = asset) = dec, 'the asset is linked to its decision';
  perform pg_temp.refuses(format('update public.growth_content_assets set decision_id = %L where id = %L', gen_random_uuid(), asset), 'foreign key');

  -- ════════════ 7. PROVIDIA TODAY: one edition per day, pointing at an approved version ════════════
  r := public.today_record_edition(jsonb_build_object('edition_date', '2026-10-26', 'asset_id', asset, 'version_id', ver2, 'no_news', false, 'item_count', 1));
  r2 := public.today_record_edition(jsonb_build_object('edition_date', '2026-10-26', 'asset_id', asset, 'version_id', ver2, 'no_news', false, 'item_count', 1));
  assert r->>'editionId' = r2->>'editionId', 're-recording the day keeps one edition';
  perform pg_temp.refuses(format($q$select public.today_record_edition(jsonb_build_object('edition_date', '2026-10-27', 'asset_id', %L, 'version_id', %L, 'no_news', false, 'item_count', 1))$q$, asset, ver), 'today:version_not_approved');
  perform pg_temp.refuses(format($q$insert into public.today_editions (edition_date, asset_id, version_id, no_news, item_count) values ('2026-10-28', %L, %L, true, 3)$q$, asset, ver2), 'today_editions');

  -- ════════════ 8. DISTRIBUTION: idempotent enqueue, one claim per job, failure, retry, dead letter ════════════
  r := public.distribution_enqueue(jsonb_build_object('content_version_id', ver2, 'channel', 'web', 'schedule_slot', '2026-10-26', 'payload', '{"path":"/newsroom/career-question-ai-agent-engineer"}'::jsonb));
  j_web := (r->>'jobId')::uuid;
  assert (r->>'created')::boolean, 'first enqueue creates';
  assert not (public.distribution_enqueue(jsonb_build_object('content_version_id', ver2, 'channel', 'web', 'schedule_slot', '2026-10-26', 'payload', '{"different":"payload"}'::jsonb))->>'created')::boolean, 'the same (version, channel, segment, slot) is the same job, whatever the payload';
  j_social := (public.distribution_enqueue(jsonb_build_object('content_version_id', ver2, 'channel', 'social', 'schedule_slot', '2026-10-26', 'max_attempts', 2, 'payload', '{"posts":["x"]}'::jsonb))->>'jobId')::uuid;
  j_tg := (public.distribution_enqueue(jsonb_build_object('content_version_id', ver2, 'channel', 'telegram', 'schedule_slot', '2026-10-26', 'payload', '{"text":"x"}'::jsonb))->>'jobId')::uuid;
  assert (select count(distinct idempotency_key) from public.growth_distribution_jobs where content_version_id = ver2) = 3, 'three channels, three distinct idempotency keys';
  assert (select idempotency_key from public.growth_distribution_jobs where id = j_web) = public.distribution_idempotency_key(ver2, 'web', 'all', '2026-10-26'), 'the stored key is the documented function of (version, channel, segment, slot)';
  update public.growth_distribution_jobs set scheduled_for = now() - interval '1 minute' where content_version_id = ver2;
  -- the worker, run twice (and by a second worker): each job is claimed exactly once
  claimed := public.distribution_claim('m30-worker-a', 10, 300);
  assert jsonb_array_length(claimed) = 3, 'the first run claims the three due jobs';
  assert jsonb_array_length(public.distribution_claim('m30-worker-a', 10, 300)) = 0 and jsonb_array_length(public.distribution_claim('m30-worker-b', 10, 300)) = 0, 'the second run, and a second worker, claim nothing';
  assert (select max(attempts) from public.growth_distribution_jobs where content_version_id = ver2) = 1, 'one attempt per job';
  -- send and result recorded: web and telegram are accepted by their provider, social fails
  perform public.distribution_complete(jsonb_build_object('job_id', j_web, 'worker', 'm30-worker-a', 'outcome', 'sent', 'external_id', '/newsroom/career-question-ai-agent-engineer'));
  perform public.distribution_complete(jsonb_build_object('job_id', j_tg, 'worker', 'm30-worker-a', 'outcome', 'exported', 'metrics', '{"note":"adapter not connected: needs a Telegram bot token"}'::jsonb));
  assert (select status || '/' || publication_state from public.growth_distribution_jobs where id = j_web) = 'sent/published', 'sent is recorded only on a provider acceptance';
  assert (select status || '/' || publication_state || '/' || coalesce(external_id, '-') from public.growth_distribution_jobs where id = j_tg) = 'exported/exported/-', 'an export is not a send and invents no external id';
  perform pg_temp.refuses(format($q$select public.distribution_complete(jsonb_build_object('job_id', %L, 'worker', 'm30-worker-a', 'outcome', 'sent'))$q$, j_web), 'distribution:not_claimed');
  assert (select count(*) from public.growth_distribution_results where job_id = j_web and outcome = 'sent') = 1, 'exactly one sent record per send';
  -- failure and retry, then dead letter at max attempts (2)
  r := public.distribution_fail(jsonb_build_object('job_id', j_social, 'worker', 'm30-worker-a', 'error', 'timeout', 'retryable', true));
  assert r->>'status' = 'retry_wait' and (r->>'retryInSeconds')::int = 60, 'a transient failure waits 60 seconds: ' || r::text;
  assert jsonb_array_length(public.distribution_claim('m30-worker-a', 10, 300)) = 0, 'a job in backoff is not claimable';
  update public.growth_distribution_jobs set next_attempt_at = now() - interval '1 second' where id = j_social;
  claimed := public.distribution_claim('m30-worker-b', 10, 300);
  assert claimed->0->>'id' = j_social::text and (claimed->0->>'attempt')::int = 2, 'the retry is claimed as attempt 2';
  r := public.distribution_fail(jsonb_build_object('job_id', j_social, 'worker', 'm30-worker-b', 'error', 'timeout', 'retryable', true));
  assert r->>'status' = 'dead_letter', 'retries are bounded: dead letter at max_attempts';
  assert (select dead_lettered_at is not null and last_error = 'timeout' from public.growth_distribution_jobs where id = j_social), 'the dead letter keeps its time and reason';
  assert (select count(*) from public.growth_distribution_results where job_id = j_social and outcome = 'retry') = 1 and (select count(*) from public.growth_distribution_results where job_id = j_social and outcome = 'failed') = 1, 'every attempt has a result row';
  update public.growth_distribution_jobs set next_attempt_at = null where id = j_social;
  assert jsonb_array_length(public.distribution_claim('m30-worker-b', 10, 300)) = 0, 'a dead letter is never claimed again';
  perform pg_temp.refuses(format($q$select public.distribution_requeue(%L, 'x')$q$, j_social), 'distribution:reason_required');
  assert (public.distribution_requeue(j_social, 'provider outage resolved, checked the dashboard by hand')->>'requeued')::boolean, 'only a human, with a reason, puts a dead letter back';

  -- ════════════ 9. MEASUREMENT and LEARNING: experiment guardrails stop a harmful winner, and the decision cites the same observation ids ════════════
  r := public.experiments_api_define('m30-def-0001', jsonb_build_object('definition', '{
    "key":"m30-post-copy","name":"Post copy","salt":"salt-m30-abc","surface":"distribution.post_copy","unit":"anonymous",
    "layer":{"key":"layer-m30","start":0,"end":5000},
    "hypothesis":{"statement":"A benefit-led post wording increases clicks on our own distribution posts.","prediction":{"direction":"increase","minEffect":0.01}},
    "population":{},
    "variants":[
      {"key":"control","label":"Plain","weight":1,"isControl":true,"touches":[],"params":{},"a11y":{"keepsFocusIndicators":true,"keepsAccessibleLabels":true,"keepsKeyboardOrder":true,"keepsContrast":true},"privacy":{"collectsNewPersonalData":false},"changesTruth":false},
      {"key":"benefit","label":"Benefit","weight":1,"isControl":false,"touches":["distribution.post_copy"],"params":{"wording":"benefit"},"a11y":{"keepsFocusIndicators":true,"keepsAccessibleLabels":true,"keepsKeyboardOrder":true,"keepsContrast":true},"privacy":{"collectsNewPersonalData":false},"changesTruth":false}
    ],
    "primaryMetric":{"key":"post_clicked","description":"Clicked the post link"},
    "secondaryMetrics":[],
    "guardrails":[{"key":"unsub_guard","kind":"trust","metric":"unsubscribed","description":"Unsubscribe rate","maxAbsoluteHarm":0.01,"minExposurePerVariant":100}],
    "sample":{"minPerVariant":100,"plannedPerVariant":100,"minDurationDays":7,"maxDurationDays":28},
    "alpha":{"level":0.05,"spending":"none","maxLooks":1}
  }'::jsonb));
  begin
    e := (r->>'experimentId')::uuid;
    perform public.experiments_api_start('m30-sta-0001', jsonb_build_object('experiment_id', e));
    hash := (select definition_hash from public.growth_experiments where id = e);
    for n in 1..240 loop
      insert into public.experiment_exposures (experiment_id, subject_hash, variant) values (e, encode(sha256(convert_to('m30-s' || n, 'UTF8')), 'hex'), case when n % 2 = 0 then 'control' else 'benefit' end) on conflict do nothing;
    end loop;
    insert into public.experiment_metric_events (experiment_id, subject_hash, metric)
      select e, subject_hash, 'post_clicked' from public.experiment_exposures where experiment_id = e and variant = 'benefit' and (('x' || substr(subject_hash, 1, 4))::bit(16)::int % 100) < 40 on conflict do nothing;
    insert into public.experiment_metric_events (experiment_id, subject_hash, metric)
      select e, subject_hash, 'unsubscribed' from public.experiment_exposures where experiment_id = e and variant = 'benefit' and (('x' || substr(subject_hash, 1, 4))::bit(16)::int % 100) < 30 on conflict do nothing;
    d := public.experiments_api_counts(jsonb_build_object('experiment_id', e));
    cnt := jsonb_build_object('control', jsonb_build_object('exposed', (d->'variants'->'control'->>'exposed')::int, 'converted', coalesce((d->'variants'->'control'->'metrics'->>'post_clicked')::int, 0)),
                              'benefit', jsonb_build_object('exposed', (d->'variants'->'benefit'->>'exposed')::int, 'converted', coalesce((d->'variants'->'benefit'->'metrics'->>'post_clicked')::int, 0)));
    -- the guardrail (unsubscribe rate) is breached by the "winner": the analysis is blocking and can only be stopped
    r := public.experiments_api_save_analysis('m30-an-0001', jsonb_build_object('experiment_id', e, 'as_of', now(), 'definition_hash', hash, 'recommendation', 'stop', 'blocking', true,
          'reason_codes', '["guardrail_breached"]'::jsonb, 'reasons', '["Guardrail unsub_guard breached: unsubscribes rose well beyond the allowed harm"]'::jsonb, 'counts', cnt, 'result', '{}'::jsonb));
    an := (r->>'analysisId')::uuid;
    perform pg_temp.refuses(format($q$select public.experiments_api_record_decision('m30-dec-0001', jsonb_build_object('experiment_id', %L, 'analysis_id', %L, 'decision', 'ship', 'learning', '{"kind":"adopt_variant","statement":"x","conclusive":true}'::jsonb))$q$, e, an), 'experiments:ship_not_supported');
    perform pg_temp.refuses(format($q$select public.experiments_api_record_decision('m30-dec-0002', jsonb_build_object('experiment_id', %L, 'analysis_id', %L, 'decision', 'extend', 'override_reason', 'we would like more data before stopping', 'learning', '{"kind":"needs_more_data","statement":"x","conclusive":false}'::jsonb))$q$, e, an), 'experiments:blocking_requires_stop');
    r := public.experiments_api_record_decision('m30-dec-0003', jsonb_build_object('experiment_id', e, 'analysis_id', an, 'decision', 'stop', 'observation_ids', jsonb_build_array(obs1, obs2), 'decided_by', 'operator:m30',
          'learning', '{"kind":"guardrail_stop","statement":"The benefit wording raised unsubscribes beyond the allowed harm, so it was stopped.","conclusive":false,"area":"distribution","surface":"distribution.post_copy"}'::jsonb));
    assert r->>'hypothesisOutcome' = 'inconclusive', 'a guardrail stop never refutes the idea';
    assert (select status from public.growth_experiments where id = e) = 'stopped', 'the experiment is stopped';
    assert exists (select 1 from public.growth_decision_evidence where decision_id = (r->>'growthDecisionId')::uuid and observation_id = obs1), 'the learning decision cites the same observation id as the content decision';
    assert (select count(*) from public.experiment_learnings where experiment_id = e and kind = 'guardrail_stop') = 1, 'the learning is recorded';
    perform pg_temp.refuses('update public.experiment_decisions set decision = ''ship''', 'append-only');
  end;

  -- the run can be completed step by step; an unknown step is refused
  perform public.growth_api_checkpoint_run('m30-chk-0001', jsonb_build_object('run_id', run_id, 'step', 'read_state'));
  perform pg_temp.refuses(format($q$select public.growth_api_checkpoint_run('m30-chk-0002', jsonb_build_object('run_id', %L, 'step', 'made-up-step'))$q$, run_id), 'growth:step_not_in_plan');
  raise notice 'm30-growth: signal -> demand -> decision -> asset -> edition -> distribution -> learning chain verified in the database';
end $$;

rollback;
