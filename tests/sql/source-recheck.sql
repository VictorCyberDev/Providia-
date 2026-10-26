-- Functional tests for public.source_recheck_context / source_record_recheck / source_mark_expired (0042) and the change-log
-- view (0044). Run by scripts/rehearse-migrations.sh. Stops at the first violated expectation. Rolls back everything.
\set ON_ERROR_STOP on
begin;

insert into public.opportunity_providers (id, slug, name) values ('provider:sr', 'sr', 'SR');
insert into public.opportunity_programmes (id, provider_id, slug, name) values ('programme:sr:p', 'provider:sr', 'p', 'P');
insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline)
values ('cycle:sr-1', 'programme:sr:p', '1', 'sr-1', 'SR 1', 'https://example.org/apply', current_date + 30),
       ('cycle:sr-2', 'programme:sr:p', '2', 'sr-2', 'SR 2', 'https://example.org/apply', current_date + 30);

create function pg_temp.rc(p_cycle text, p_hash text, p_avail boolean, p_state text, p_scope text default 'none', p_facts jsonb default '[]', p_changes jsonb default '[]', p_status int default 200, p_url text default 'https://example.org/apply')
returns jsonb language sql as $$
  select public.source_record_recheck(p_cycle, p_url, p_url, p_hash, p_status, p_avail, p_url, p_scope, p_state, p_facts, p_changes, '{"ambiguous":[]}'::jsonb, 'facts-1')
$$;
create function pg_temp.fact(k text, v text) returns jsonb language sql as $$
  select jsonb_build_object('key', k, 'value', to_jsonb(v), 'fingerprint', encode(extensions.digest(k || '=' || v, 'sha256'), 'hex'), 'method', 'keyword_date', 'snippet', 'Deadline: ' || v)
$$;
create function pg_temp.chg(k text, ctype text, kind text, o text, n text, aff text[]) returns jsonb language sql as $$
  select jsonb_build_object('fact_key', k, 'change_type', ctype, 'kind', kind, 'old_value', to_jsonb(o), 'new_value', to_jsonb(n), 'materiality', 'material', 'affected_fact_keys', to_jsonb(aff), 'reason', kind || ' ' || coalesce(o, '-') || ' -> ' || n)
$$;
create function pg_temp.fails(sql text, pattern text) returns boolean language plpgsql as $$
begin execute sql; return false;
exception when others then return sqlerrm like pattern; end $$;

do $$
declare
  r jsonb; ctx jsonb; sid bigint; n int; st text; h1 text := repeat('a', 64); h2 text := repeat('b', 64); h3 text := repeat('c', 64);
  d0 text := (current_date + 30)::text; d1 text := (current_date + 45)::text; lkg1 bigint; lkg2 bigint;
begin
  -- 1. nothing is known before the first check
  ctx := public.source_recheck_context('cycle:sr-1', 'https://example.org/apply');
  assert ctx->'health' = 'null'::jsonb, 'no health before first check';
  assert ctx->'previousFacts' = '[]'::jsonb, 'no previous facts before first check';
  assert ctx->'canonical'->>'deadline' = d0, 'context carries the canonical deadline';
  assert (ctx->>'strictVerified')::boolean = false, 'not strictly verified';

  -- 2. first accepted observation: facts stored as observations, no change, no_meaningful_change event, healthy
  r := pg_temp.rc('cycle:sr-1', h1, true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d0), pg_temp.fact('application_url', 'https://example.org/apply/form')));
  sid := (r->>'sourceId')::bigint;
  lkg1 := (r->>'snapshotId')::bigint;
  assert r->'events' = '["no_meaningful_change"]'::jsonb, 'first check without differences is no_meaningful_change: ' || (r->>'events');
  assert (select count(*) from public.source_snapshot_facts where snapshot_id = lkg1) = 2, 'two observed facts stored';
  assert (select last_known_good_snapshot_id from public.source_health where source_id = sid) = lkg1, 'LKG set';
  assert (select count(*) from public.opportunity_fact_evidence) = 0, 'observed facts are not evidence';
  assert (select verification_state from public.opportunity_cycles where id = 'cycle:sr-1') <> 'verified', 'never verified automatically';

  -- 3. context now returns the last-known-good facts
  ctx := public.source_recheck_context('cycle:sr-1', 'https://example.org/apply');
  assert jsonb_array_length(ctx->'previousFacts') = 2 and ctx->>'lastKnownGoodSnapshotId' = lkg1::text, 'context returns LKG facts';
  assert ctx->'health'->>'state' = 'healthy', 'context health';

  -- 4. a deadline change: change event + flag on ONLY the deadline; application_url untouched; cycle state untouched
  r := pg_temp.rc('cycle:sr-1', h2, true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d1), pg_temp.fact('application_url', 'https://example.org/apply/form')),
        jsonb_build_array(pg_temp.chg('deadline', 'deadline', 'deadline_changed', d0, d1, array['deadline'])));
  lkg2 := (r->>'snapshotId')::bigint;
  assert r->'events' = '["material_change"]'::jsonb, 'material_change event';
  assert jsonb_array_length(r->'changeEventIds') = 1, 'one change event';
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-1' and flag_state = 'open' and fact_key = 'deadline') = 1, 'deadline flagged';
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-1' and fact_key <> 'deadline') = 0, 'no other fact flagged (fact-level, not cycle-level)';
  assert (select before_snapshot_id from public.opportunity_change_events where id = (r->'changeEventIds'->>0)::bigint) = lkg1, 'change links before snapshot (last known good)';
  assert (select editorial_state from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-1') = 'discovered', 'unverified cycle state is not moved by a recheck';
  assert (select deadline from public.opportunity_cycles where id = 'cycle:sr-1') = current_date + 30, 'canonical deadline is never edited by a recheck';
  assert (select last_known_good_snapshot_id from public.source_health where source_id = sid) = lkg2, 'LKG advanced on accepted observation';

  -- 5. failures: one is degraded, no facts, LKG preserved; the DB refuses an unsupported state or facts on a failure
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-1', repeat('d',64), false, 'unavailable', 'none', '[]', '[]', 503)$q$, '%not supported%'), 'one failure cannot be unavailable';
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-1', repeat('d',64), false, 'degraded', 'none', jsonb_build_array(pg_temp.fact('deadline', '2030-01-01')), '[]', 503)$q$, '%cannot carry facts%'), 'failure with facts refused';
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-1', repeat('d',64), true, 'healthy', 'cross_site')$q$, '%cross-site%'), 'available cross-site refused';
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-1', repeat('d',64), true, 'expired')$q$, '%expired%'), 'expired cannot be set here';
  r := pg_temp.rc('cycle:sr-1', repeat('d', 64), false, 'degraded', 'none', '[]', '[]', 503);
  assert r->'events' = '["degraded"]'::jsonb, 'degraded event once';
  assert (select last_known_good_snapshot_id from public.source_health where source_id = sid) = lkg2, 'a failure never moves LKG';
  assert (select stale_since is not null from public.source_health where source_id = sid), 'stale marker set';
  r := pg_temp.rc('cycle:sr-1', repeat('e', 64), false, 'degraded', 'none', '[]', '[]', 503);
  assert r->'events' = '[]'::jsonb, 'no repeat event while still degraded';
  assert (select status from public.opportunity_sources where id = sid) = 'active', 'two failures keep the M3 source active';
  r := pg_temp.rc('cycle:sr-1', repeat('f', 64), false, 'unavailable', 'none', '[]', '[]', 503);
  assert r->'events' = '["source_unavailable"]'::jsonb, 'unavailable event on third failure';
  assert (select status from public.opportunity_sources where id = sid) = 'unavailable', 'M3 source unavailable';
  assert (select count(*) from public.source_snapshot_facts where source_id = sid) = 4, 'failures stored no facts; earlier facts kept';
  assert (select count(*) from public.opportunity_source_snapshots where source_id = sid) = 5, 'every observation kept as a snapshot';

  -- 6. recovery: healthy is refused straight after unavailable; restored is required, then healthy
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-1', repeat('a',64), true, 'healthy')$q$, '%not supported%'), 'must be restored first';
  r := pg_temp.rc('cycle:sr-1', h2, true, 'restored', 'none', jsonb_build_array(pg_temp.fact('deadline', d1), pg_temp.fact('application_url', 'https://example.org/apply/form')));
  assert r->'events' = '["source_restored","no_meaningful_change"]'::jsonb, 'restored then no meaningful change: ' || (r->>'events');
  assert (select status from public.opportunity_sources where id = sid) = 'active', 'M3 source active again';
  assert (select consecutive_failures from public.source_health where source_id = sid) = 0, 'failures reset';
  assert (select stale_since is null from public.source_health where source_id = sid), 'stale marker cleared';
  r := pg_temp.rc('cycle:sr-1', h2, true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d1), pg_temp.fact('application_url', 'https://example.org/apply/form')));
  assert (select health_state from public.source_health where source_id = sid) = 'healthy', 'restored becomes healthy';
  -- the deadline flag raised in step 4 is still open: recovery clears nothing
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-1' and flag_state = 'open') = 1, 'recovery does not clear review flags';

  -- 7. cross-site redirect: recorded as a non-accepted observation, M3 source marked redirected, nothing read
  r := pg_temp.rc('cycle:sr-2', h1, true, 'healthy');
  r := pg_temp.rc('cycle:sr-2', h3, false, 'redirected', 'cross_site', '[]', '[]', 200);
  assert r->'events' = '["redirected"]'::jsonb, 'redirected event';
  assert (select status from public.opportunity_sources where cycle_id = 'cycle:sr-2') = 'redirected', 'M3 source redirected';
  -- same-site permanent redirect: replaced; same-site temporary: redirected; both accepted
  r := pg_temp.rc('cycle:sr-2', h1, true, 'replaced', 'same_site_permanent');
  assert r->'events' = '["replaced","no_meaningful_change"]'::jsonb, 'replaced event: ' || (r->>'events');
  assert (select status from public.opportunity_sources where cycle_id = 'cycle:sr-2') = 'active', 'M3 source active after accepted observation';
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-2', repeat('a',64), true, 'replaced', 'none')$q$, '%not supported%'), 'replaced needs a permanent same-site redirect';
  -- material changes with minor entries only never raise flags
  r := pg_temp.rc('cycle:sr-2', h2, true, 'redirected', 'same_site_temporary', jsonb_build_array(pg_temp.fact('deadline', d0)),
        jsonb_build_array(jsonb_build_object('fact_key', 'status', 'change_type', 'other', 'kind', 'fact_unobserved', 'old_value', '"open"', 'new_value', null, 'materiality', 'minor', 'affected_fact_keys', '[]'::jsonb, 'reason', 'status no longer stated')));
  assert r->'events' = '["redirected","no_meaningful_change"]'::jsonb, 'minor changes are not material: ' || (r->>'events');
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-2') = 0, 'minor change raises no flag';

  -- 8. invalid change payloads are refused
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-2', repeat('1',64), true, 'redirected', 'same_site_temporary', '[]', jsonb_build_array(jsonb_build_object('fact_key','funding','change_type','other','materiality','material','affected_fact_keys','[]'::jsonb)))$q$, '%unsupported changed fact%'), 'only observed fact keys';
  assert pg_temp.fails($q$select pg_temp.rc('cycle:sr-2', repeat('1',64), true, 'redirected', 'same_site_temporary', '[]', jsonb_build_array(jsonb_build_object('fact_key','deadline','change_type','deadline','materiality','material','affected_fact_keys','["funding"]'::jsonb)))$q$, '%unsupported affected fact%'), 'only observed affected keys';
end $$;

-- 9. strict verification is demoted ONLY when a changed fact is part of its verified basis
do $$
declare
  r jsonb; sid bigint; snap bigint; k text; ev bigint; before_state text; d0 text := (current_date + 30)::text; d1 text := (current_date + 50)::text;
  facts text[] := array['status','deadline','funding','eligibility','requirements','official_url'];
begin
  insert into public.opportunity_cycles (id, programme_id, cycle_key, legacy_slug, title, official_url, deadline)
  values ('cycle:sr-v', 'programme:sr:p', 'v', 'sr-v', 'SR V', 'https://example.org/verified', current_date + 30);
  r := public.source_record_recheck('cycle:sr-v', 'https://example.org/verified', 'https://example.org/verified', repeat('a', 64), 200, true, 'https://example.org/verified', 'none', 'healthy',
        jsonb_build_array(pg_temp.fact('deadline', d0)), '[]', '{"ambiguous":[]}', 'facts-1');
  sid := (r->>'sourceId')::bigint; snap := (r->>'snapshotId')::bigint;
  perform private.m3_transition_cycle('cycle:sr-v', 'source_captured', 'system');
  perform private.m3_transition_cycle('cycle:sr-v', 'structured', 'system');
  perform private.m3_transition_cycle('cycle:sr-v', 'editorial_review', 'system');
  foreach k in array facts loop
    perform private.m3_record_fact_evidence('cycle:sr-v', k, to_jsonb(k || '-value'), sid, snap, 'supported', 'verified', 'editor:test', 'checked on the official page');
  end loop;
  perform private.m3_verify_cycle('cycle:sr-v', facts, 'editor:test', 'test verification');
  assert (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-v'), 'precondition: strictly verified';

  -- a change to a fact OUTSIDE the verified basis (application_url): flagged, verification stands
  r := pg_temp.rc('cycle:sr-v', repeat('b', 64), true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d0), pg_temp.fact('application_url', 'https://example.org/new')),
        jsonb_build_array(pg_temp.chg('application_url', 'application_url', 'application_url_changed', 'https://example.org/old', 'https://example.org/new', array['application_url'])), 200, 'https://example.org/verified');
  assert (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-v'), 'a change outside the verified basis does not demote verification';
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-v' and fact_key = 'application_url' and flag_state = 'open') = 1, 'application_url flagged';
  assert (select count(*) from public.source_fact_flags where cycle_id = 'cycle:sr-v' and fact_key = 'deadline') = 0, 'deadline not flagged by an application_url change';

  -- a change to a verified fact (deadline) goes through M3 and demotes strict verification
  r := pg_temp.rc('cycle:sr-v', repeat('c', 64), true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d1), pg_temp.fact('application_url', 'https://example.org/new')),
        jsonb_build_array(pg_temp.chg('deadline', 'deadline', 'deadline_changed', d0, d1, array['deadline'])), 200, 'https://example.org/verified');
  assert (select editorial_state from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-v') = 'reverify_required', 'verified-fact change requires re-verification through M3';
  assert not (select strict_verified from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-v'), 'strict verification demoted';
  assert (select verification_state from public.opportunity_cycles where id = 'cycle:sr-v') = 'needs_review', 'projection follows M3';
  assert (select count(*) from public.opportunity_change_events where cycle_id = 'cycle:sr-v' and fact_key = 'deadline') = 1, 'M3 recorded exactly one change event';
  assert (select deadline from public.opportunity_cycles where id = 'cycle:sr-v') = current_date + 30, 'canonical deadline still untouched';
  assert (select count(*) from public.opportunity_fact_evidence where cycle_id = 'cycle:sr-v') = 6, 'no evidence was added or altered by the recheck';
  -- recovery or later clean checks never re-verify
  r := pg_temp.rc('cycle:sr-v', repeat('c', 64), true, 'healthy', 'none', jsonb_build_array(pg_temp.fact('deadline', d1)), '[]', 200, 'https://example.org/verified');
  assert (select editorial_state from public.opportunity_cycle_editorial_state where cycle_id = 'cycle:sr-v') = 'reverify_required', 'a clean check does not restore verification';
end $$;

-- 10. expiry: sources of cycles that are no longer live become expired, once
do $$
declare n int;
begin
  update public.opportunity_cycles set status = 'closed' where id = 'cycle:sr-2';
  n := public.source_mark_expired(100);
  assert n = 1, 'one source expired: ' || n;
  assert (select health_state from public.source_health h join public.opportunity_sources s on s.id = h.source_id where s.cycle_id = 'cycle:sr-2') = 'expired', 'expired state';
  assert (select count(*) from public.source_events where cycle_id = 'cycle:sr-2' and event_type = 'expired') = 1, 'one expired event';
  assert (select last_known_good_snapshot_id is not null from public.source_health h join public.opportunity_sources s on s.id = h.source_id where s.cycle_id = 'cycle:sr-2'), 'expiry keeps last-known-good';
  assert public.source_mark_expired(100) = 0, 'idempotent';
end $$;

-- 11. the change-log projection shows one timeline
do $$ begin
  assert (select count(*) from public.source_change_log where cycle_id = 'cycle:sr-1' and entry_type = 'fact_change') = 1, 'fact change in log';
  assert (select count(*) from public.source_change_log where cycle_id = 'cycle:sr-1' and detail_type = 'source_unavailable') = 1, 'source event in log';
end $$;

-- 12. history is append-only
do $$ begin
  assert pg_temp.fails($q$update public.source_events set detail = '{}'$q$, '%append-only%'), 'source_events update refused';
  assert pg_temp.fails($q$delete from public.source_snapshot_facts$q$, '%append-only%'), 'snapshot facts delete refused';
  assert pg_temp.fails($q$update public.source_fact_flags set reason = 'x'$q$, '%clear%'), 'flag content cannot be edited';
  assert pg_temp.fails($q$delete from public.source_fact_flags$q$, '%never deleted%'), 'flags are never deleted';
end $$;

-- 13. privileges: clients and even service_role cannot write the tables directly; anon cannot call anything
set local role service_role;
do $$ begin
  assert (select count(*) from public.source_health) > 0, 'service_role can read health';
  begin insert into public.source_events (source_id, event_type) values (1, 'expired'); raise exception 'service_role inserted into source_events';
  exception when insufficient_privilege then null; end;
  begin update public.source_health set health_state = 'healthy'; raise exception 'service_role updated source_health';
  exception when insufficient_privilege then null; end;
  begin insert into public.source_fact_flags (cycle_id, fact_key, reason) values ('cycle:sr-1', 'deadline', 'x'); raise exception 'service_role inserted a flag';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin perform public.source_recheck_context('cycle:sr-1', 'https://example.org/apply'); raise exception 'anon executed context';
  exception when insufficient_privilege then null; end;
  begin perform public.source_record_recheck('cycle:sr-1','https://example.org/apply','https://example.org/apply',repeat('a',64),200,true,null,'none','healthy','[]','[]','{}','x'); raise exception 'anon executed record';
  exception when insufficient_privilege then null; end;
  begin perform public.source_mark_expired(1); raise exception 'anon executed expire';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.source_change_log; raise exception 'anon read the change log';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'source-recheck: all expectations held' as result;
