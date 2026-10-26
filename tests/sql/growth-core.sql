-- Functional + safety-boundary test for the Growth Runtime (0065-0069). Rolls back everything it creates.
\set ON_ERROR_STOP on
begin;

do $$
declare
  r jsonb; r2 jsonb; run_id uuid; sig uuid; obj uuid; obs uuid; dec uuid; asset uuid; ver uuid; job uuid; hyp uuid; exp uuid;
  n int; msg text;
begin
  -- ── runs: idempotent start, resumable checkpoint ──
  r := public.growth_api_start_run('key-run-0001', '{"run_key":"daily.2026-01-01","kind":"daily","plan":["sense","decide","create"]}');
  run_id := (r->'run'->>'id')::uuid;
  assert r->>'nextStep' = 'sense', 'first step is sense, got ' || (r->>'nextStep');
  r2 := public.growth_api_start_run('key-run-0001', '{"run_key":"daily.2026-01-01","kind":"daily","plan":["sense","decide","create"]}');
  assert (r2->>'replayed')::boolean, 'same key replays';
  r2 := public.growth_api_start_run('key-run-0002', '{"run_key":"daily.2026-01-01","kind":"daily","plan":["sense","decide","create"]}');
  assert (r2->'run'->>'id')::uuid = run_id and (r2->>'created')::boolean = false, 'a retried run_key resumes the same run';
  begin perform public.growth_api_start_run('key-run-0001', '{"run_key":"other","kind":"daily","plan":["a"]}'); assert false, 'key reuse with a different payload accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:idempotency_key_reused', msg; end;
  begin perform public.growth_api_start_run('short', '{"run_key":"x","kind":"daily","plan":["a"]}'); assert false, 'short key accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:bad_idempotency_key', msg; end;
  r := public.growth_api_checkpoint_run('key-chk-0001', jsonb_build_object('run_id', run_id, 'step', 'sense', 'cursor', '{"signals":3}'::jsonb));
  assert r->>'nextStep' = 'decide', 'resume points at the next unfinished step';
  r := public.growth_api_read_state('{}');
  assert (r->'run'->>'id')::uuid = run_id and r->>'nextStep' = 'decide', 'read_state with no id resumes the latest unfinished run';
  begin perform public.growth_api_checkpoint_run('key-chk-0002', jsonb_build_object('run_id', run_id, 'step', 'not-a-step')); assert false;
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:step_not_in_plan', msg; end;
  perform public.growth_api_checkpoint_run('key-chk-0003', jsonb_build_object('run_id', run_id, 'step', 'decide'));
  r := public.growth_api_checkpoint_run('key-chk-0004', jsonb_build_object('run_id', run_id, 'step', 'create'));
  assert r->'run'->>'status' = 'completed', 'all steps done completes the run';

  -- ── signals: k-anonymity, connected sources only, idempotent ──
  r := public.growth_api_record_signal('key-sig-0001', jsonb_build_object('source_slug','internal.analytics','kind','event_count','signal_key','event:search:2026-01-01','occurred_on','2026-01-01','value',12,'distinct_users',12,'user_derived',true,'dims','{"name":"search"}'::jsonb,'market','{"country":"ng"}'::jsonb,'run_id',run_id));
  sig := (r->>'signalId')::uuid;
  assert sig is not null and (r->>'created')::boolean, 'signal stored';
  r2 := public.growth_api_record_signal('key-sig-0002', jsonb_build_object('source_slug','internal.analytics','kind','event_count','signal_key','event:search:2026-01-01','occurred_on','2026-01-01','value',12,'distinct_users',12,'user_derived',true));
  assert (r2->>'signalId')::uuid = sig and not (r2->>'created')::boolean, 'same signal_key does not duplicate';
  r := public.growth_api_record_signal('key-sig-0003', jsonb_build_object('source_slug','internal.analytics','kind','event_count','signal_key','event:tiny','occurred_on','2026-01-01','value',3,'distinct_users',4,'user_derived',true));
  assert (r->>'suppressed')::boolean, 'a cell with 4 users is suppressed';
  assert not exists (select 1 from public.growth_signals where signal_key = 'event:tiny'), 'suppressed cell was not stored';
  begin insert into public.growth_signals (source_id, signal_key, kind, occurred_on, value, distinct_users, user_derived)
        select id, 'direct', 'x_kind', current_date, 1, 4, true from public.growth_sources limit 1; assert false, 'table accepted k<5';
  exception when check_violation then null; end;
  begin perform public.growth_api_record_signal('key-sig-0004', jsonb_build_object('source_slug','external.search_console','kind','search_volume','signal_key','sc1','occurred_on','2026-01-01','value',100)); assert false, 'unconnected source produced a signal';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:source_not_connected', msg; end;

  -- ── demand objects, observations, score traceability ──
  r := public.growth_api_upsert_demand_object('key-do-0001', '{"dedupe_key":"chevening|nigeria|uk|apply|-","intent":"chevening deadline","geography":"united-kingdom","lifecycle_stage":"apply"}');
  obj := (r->>'demandObjectId')::uuid;
  r2 := public.growth_api_upsert_demand_object('key-do-0002', '{"dedupe_key":"chevening|nigeria|uk|apply|-","intent":"chevening deadline"}');
  assert (r2->>'demandObjectId')::uuid = obj and not (r2->>'created')::boolean, 'same demand dedupes';
  r := public.growth_api_record_observation('key-ob-0001', jsonb_build_object('demand_object_id', obj, 'signal_id', sig, 'obs_key', 'sig:' || sig, 'metric', 'searches', 'value', 12, 'observed_on', '2026-01-01'));
  obs := (r->>'observationId')::uuid;
  assert (select distinct_users from public.growth_demand_observations where id = obs) = 12, 'observation inherits signal user count';
  r := public.growth_api_record_observation('key-ob-0002', jsonb_build_object('demand_object_id', obj, 'obs_key', 'tiny', 'metric', 'searches', 'value', 2, 'distinct_users', 2, 'observed_on', '2026-01-01', 'source_slug', 'internal.analytics'));
  assert (r->>'suppressed')::boolean, 'observation under k is suppressed';
  begin perform public.growth_api_set_score('key-sc-0001', jsonb_build_object('demand_object_id', obj, 'score', 10, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids',jsonb_build_array(obs)))))); assert false, 'mismatched sum accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:score_mismatch', msg; end;
  begin perform public.growth_api_set_score('key-sc-0002', jsonb_build_object('demand_object_id', obj, 'score', 4, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids',jsonb_build_array(gen_random_uuid())))))); assert false, 'foreign observation accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:foreign_observation', msg; end;
  begin perform public.growth_api_set_score('key-sc-0003', jsonb_build_object('demand_object_id', obj, 'score', 4, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids','[]'::jsonb))))); assert false, 'untraceable term accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:untraceable_term', msg; end;
  perform public.growth_api_set_score('key-sc-0004', jsonb_build_object('demand_object_id', obj, 'score', 4, 'breakdown', jsonb_build_object('terms', jsonb_build_array(jsonb_build_object('name','volume','points',4,'observation_ids',jsonb_build_array(obs))))));
  assert (select priority_score from public.growth_demand_objects where id = obj) = 4, 'score stored';

  -- ── decisions: evidence required, append-only, explainable ──
  begin perform public.growth_api_record_decision('key-de-0001', '{"kind":"create_content","subject_type":"demand_object","summary":"s","rationale":"r"}'); assert false, 'evidence-free create_content accepted';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:decision_requires_evidence', msg; end;
  r := public.growth_api_record_decision('key-de-0002', '{"kind":"hold","subject_type":"other","summary":"nothing to do","rationale":"no data yet","no_evidence_reason":"no connected signals today"}');
  assert r->>'evidenceCount' = '0', 'explicit hold without evidence is allowed';
  r := public.growth_api_record_decision('key-de-0003', jsonb_build_object('run_id', run_id, 'kind','create_content','subject_type','demand_object','subject_id',obj,'summary','Write chevening deadline guide','rationale','12 searchers, no guide','observation_ids',jsonb_build_array(obs),'signal_ids',jsonb_build_array(sig)));
  dec := (r->>'decisionId')::uuid;
  assert r->>'evidenceCount' = '2', 'two evidence rows';
  r := public.growth_api_explain_decision(jsonb_build_object('decision_id', dec));
  assert jsonb_array_length(r->'evidence') = 2, 'explain lists the evidence';
  assert (r->'demandObjects'->0->>'priorityScore')::numeric = 4, 'explain carries the demand object score';
  assert r->'evidence'->0->'signal'->>'source' = 'internal.analytics' or r->'evidence'->1->'signal'->>'source' = 'internal.analytics', 'explain names the signal source';
  begin update public.growth_decisions set summary = 'x'; assert false, 'decision updated';
  exception when raise_exception then null; end;
  begin delete from public.growth_decision_evidence; assert false, 'evidence deleted';
  exception when raise_exception then null; end;

  -- ── content: unsourced cannot be approved, unapproved cannot be distributed ──
  asset := (public.growth_api_create_content_asset('key-ca-0001', jsonb_build_object('slug','chevening-deadline','kind','guide','title','Chevening deadline','demand_object_id',obj,'decision_id',dec))->>'assetId')::uuid;
  begin perform public.growth_api_create_content_asset('key-ca-0002', '{"slug":"chevening-deadline","kind":"guide","title":"dup"}'); assert false;
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:slug_taken', msg; end;
  r := public.growth_api_create_content_version('key-cv-0001', jsonb_build_object('asset_id', asset, 'title','v1','body','body text','sources','[{"source_type":"growth_signal","ref":"sig"}]'::jsonb));
  ver := (r->>'versionId')::uuid;
  begin perform public.growth_api_approve_content_version('key-ap-0001', jsonb_build_object('version_id', ver, 'approved_by', 'editor')); assert false, 'signal-only source approved';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:unsourced_content', msg; end;
  begin perform public.growth_api_enqueue_distribution_job('key-ej-0001', jsonb_build_object('content_version_id', ver, 'channel', 'x')); assert false, 'unapproved content queued';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:content_not_approved', msg; end;
  r := public.growth_api_create_content_version('key-cv-0002', jsonb_build_object('asset_id', asset, 'title','v2','body','body text 2','sources','[{"source_type":"official_url","ref":"chevening","url":"https://www.chevening.org"}]'::jsonb));
  assert (r->>'version')::int = 2, 'version numbers increment';
  ver := (r->>'versionId')::uuid;
  perform public.growth_api_approve_content_version('key-ap-0002', jsonb_build_object('version_id', ver, 'approved_by', 'editor'));
  r := public.growth_api_enqueue_distribution_job('key-ej-0002', jsonb_build_object('content_version_id', ver, 'channel', 'x', 'scheduled_for', '2026-01-02T09:00:00Z'));
  job := (r->>'jobId')::uuid;
  r2 := public.growth_api_enqueue_distribution_job('key-ej-0003', jsonb_build_object('content_version_id', ver, 'channel', 'x', 'scheduled_for', '2026-01-02T09:00:00Z'));
  assert (r2->>'jobId')::uuid = job and not (r2->>'created')::boolean, 'same job slot does not duplicate';
  perform public.growth_api_record_distribution_result('key-dr-0001', jsonb_build_object('job_id', job, 'outcome', 'sent', 'external_ref', 'post-1'));
  assert (select status from public.growth_content_versions where id = ver) = 'published', 'sent marks the version published';

  -- ── experiments: no verdict from a tiny sample ──
  hyp := (public.growth_api_record_hypothesis('key-hy-0001', '{"hyp_key":"h1","statement":"Deadline guides convert better"}')->>'hypothesisId')::uuid;
  exp := (public.growth_api_record_experiment('key-ex-0001', jsonb_build_object('exp_key','e1','hypothesis_id',hyp,'name','guide vs list','variants','["a","b"]'::jsonb,'primary_metric','save_rate','min_sample',100))->>'experimentId')::uuid;
  begin perform public.growth_api_record_experiment_outcome('key-eo-0001', jsonb_build_object('experiment_id',exp,'variant','a','metric','save_rate','sample_size',20,'metric_value',0.3,'observed_on','2026-01-03','result','supports')); assert false, 'verdict on 20 samples';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:insufficient_sample', msg; end;
  perform public.growth_api_record_experiment_outcome('key-eo-0002', jsonb_build_object('experiment_id',exp,'variant','a','metric','save_rate','sample_size',20,'metric_value',0.3,'observed_on','2026-01-03','result','inconclusive'));

  -- ── partners / outreach / referral aggregates ──
  perform public.growth_api_upsert_partner('key-pa-0001', '{"slug":"uni-x","name":"Uni X","kind":"university"}');
  -- 0078 (M24): the operator may only plan outreach. Recording it as 'sent' needs a human approval of the exact text, so it is refused here.
  perform public.growth_api_record_outreach('key-ou-0001', '{"partner_slug":"uni-x","outreach_key":"o1","channel":"email","status":"planned"}');
  begin perform public.growth_api_record_outreach('key-ou-0002', '{"partner_slug":"uni-x","outreach_key":"o1","channel":"email","status":"sent"}'); assert false, 'operator recorded an unapproved send';
  exception when others then get stacked diagnostics msg = message_text; assert msg = 'growth:outreach_not_approved', msg; end;
  r := public.growth_api_record_referral_event('key-re-0001', '{"day":"2026-01-01","kind":"signup","channel":"whatsapp","event_count":9,"distinct_referrers":3}');
  assert (r->>'suppressed')::boolean, 'referral cell under k suppressed';

  -- ── audit + rate count ──
  perform public.growth_api_audit('{"verb":"record_signal","outcome":"ok","http_status":200}');
  assert (public.growth_api_rate_count('{"window_seconds":60}')->>'count')::int >= 1, 'rate counter sees audit rows';
end $$;

-- ── safety boundary: growth_owner can touch growth_* tables only ──
do $$
declare t record; f record; bad text := '';
begin
  for t in select n.nspname, c.relname, c.relkind from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where c.relkind in ('r', 'v', 'm', 'p', 'f') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
             and not (n.nspname = 'public' and c.relname like 'growth\_%') loop
    if has_table_privilege('growth_owner', format('%I.%I', t.nspname, t.relname), 'select,insert,update,delete,truncate') then
      bad := bad || ' ' || t.nspname || '.' || t.relname;
    end if;
  end loop;
  assert bad = '', 'growth_owner holds privileges outside growth_*:' || bad;
  assert not has_schema_privilege('growth_owner', 'auth', 'usage'), 'growth_owner can use schema auth';
  assert not has_schema_privilege('growth_owner', 'private', 'usage'), 'growth_owner can use schema private';
  assert not has_schema_privilege('growth_owner', 'public', 'create'), 'growth_owner can create in public';
  assert not pg_has_role('growth_owner', 'service_role', 'usage') and not pg_has_role('growth_owner', 'authenticated', 'usage'), 'growth_owner inherits a client role';
  -- Append-only tables expose no UPDATE/DELETE to the growth role even before the triggers.
  assert not has_table_privilege('growth_owner', 'public.growth_decisions', 'update,delete'), 'decisions mutable by growth_owner';
  assert not has_table_privilege('growth_owner', 'public.growth_audit_log', 'update,delete'), 'audit log mutable by growth_owner';
  assert not has_table_privilege('growth_owner', 'public.growth_decision_evidence', 'update,delete'), 'evidence mutable by growth_owner';
  -- Every growth_api_* function runs as growth_owner, with a pinned search_path, and is not callable by clients.
  for f in select p.oid, p.proname, p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'growth\_api\_%' loop
    assert f.prosecdef, f.proname || ' is not security definer';
    assert f.owner = 'growth_owner', f.proname || ' owner is ' || f.owner;
    assert array_to_string(f.proconfig, ',') like '%search_path=public, pg_temp%', f.proname || ' search_path not pinned';
    assert not has_function_privilege('anon', f.oid, 'execute') and not has_function_privilege('authenticated', f.oid, 'execute'), f.proname || ' callable by clients';
    assert has_function_privilege('service_role', f.oid, 'execute'), f.proname || ' not callable by service_role';
  end loop;
  -- No growth_api function body names any non-growth table.
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p', 'v') and c.relname not like 'growth\_%' loop
    for f in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname like 'growth\_api\_%' and p.prosrc ~* ('\m(from|into|update|join|table)\s+(public\.)?' || t.relname || '\M') loop
      raise exception 'growth function % references non-growth table %', f.proname, t.relname;
    end loop;
  end loop;
end $$;

-- ── clients can never read or write growth tables, nor call the verbs ──
set local role authenticated;
do $$
begin
  begin perform count(*) from public.growth_signals; assert false, 'authenticated read growth_signals';
  exception when insufficient_privilege then null; end;
  begin perform public.growth_api_read_state('{}'); assert false, 'authenticated called a growth verb';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform count(*) from public.growth_decisions; assert false, 'anon read growth_decisions';
  exception when insufficient_privilege then null; end;
  begin perform public.growth_api_audit('{"verb":"x","outcome":"ok"}'); assert false, 'anon called a growth verb';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ── growth_owner, acting as itself, cannot reach protected tables ──
set local role growth_owner;
do $$
begin
  begin perform count(*) from public.profiles; assert false, 'growth_owner read profiles';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.referrals; assert false, 'growth_owner read referrals';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set plan = 'plus'; assert false, 'growth_owner changed a plan';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.learner_evidence; assert false, 'growth_owner read learner evidence';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from auth.users; assert false, 'growth_owner read auth.users';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
