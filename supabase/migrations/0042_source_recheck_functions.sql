-- 0042_source_recheck_functions (M27): service-role-only wrappers for safe rechecking, change events and recovery.
-- Additive: three new functions. Existing M3 functions, tables and grants are NOT changed; this builds ON them.
--
--   public.source_recheck_context(cycle, normalized_url)  read: everything the app needs to plan a recheck
--   public.source_record_recheck(...)                     write: one observation, atomically
--   public.source_mark_expired(limit)                     write: sources of cycles that are no longer live -> 'expired'
--
-- Guarantees of source_record_recheck (all proven in tests/sql/source-recheck.sql):
--   * the observation itself is recorded by public.m3_observe_source (0037): snapshot append-only, source marked
--     unavailable only after three consecutive failures, M3 verification invalidated by M3's own rule when a source
--     behind a strict verification stops being active
--   * a failing observation stores no facts, never changes evidence, and never moves the last-known-good pointer
--   * the app proposes the health state; the database refuses a state its own counters do not support
--   * facts are stored only from an available, accepted observation; they are observations, never evidence
--   * a change is recorded as an immutable change event. Strict verification is demoted (through
--     private.m3_record_change) ONLY when the changed fact is part of the cycle's verified basis. Any other change
--     opens a fact-level review flag and leaves every other fact, and the verification, alone
--   * it never verifies a cycle, never writes fact evidence and never edits a cycle fact
--
-- Rollback: drop function public.source_mark_expired(integer);
--           drop function public.source_record_recheck(text,text,text,text,integer,boolean,text,text,text,jsonb,jsonb,jsonb,text);
--           drop function public.source_recheck_context(text,text);

create or replace function public.source_recheck_context(p_cycle_id text, p_normalized_url text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $$
declare
  v_cycle record;
  v_provider text;
  v_source_id bigint;
  v_h_state text;
  v_h_failures integer;
  v_h_lkg bigint;
  v_found_health boolean := false;
  v_strict boolean;
  v_vkeys text[];
  v_editorial text;
  v_prev_facts jsonb := '[]'::jsonb;
  v_prev_ambiguous jsonb := '[]'::jsonb;
  v_domains jsonb;
begin
  select c.id, c.status, c.deadline, c.opens_on, c.application_url, c.programme_id
    into v_cycle from public.opportunity_cycles c where c.id = p_cycle_id;
  if v_cycle.id is null then
    raise exception 'Unknown cycle %', p_cycle_id;
  end if;
  select p.provider_id into v_provider from public.opportunity_programmes p where p.id = v_cycle.programme_id;
  select s.id into v_source_id from public.opportunity_sources s where s.cycle_id = p_cycle_id and s.normalized_url = p_normalized_url;
  if v_source_id is not null then
    select h.health_state, h.consecutive_failures, h.last_known_good_snapshot_id into v_h_state, v_h_failures, v_h_lkg
      from public.source_health h where h.source_id = v_source_id;
    v_found_health := true;
    -- Consecutive failures are always counted from the snapshots themselves (also for sources observed before 0041).
    select count(*) into v_h_failures from public.opportunity_source_snapshots s
     where s.source_id = v_source_id and s.id > coalesce((select max(a.id) from public.opportunity_source_snapshots a where a.source_id = v_source_id and a.available), 0);
  end if;
  select st.strict_verified, st.verified_fact_keys, st.editorial_state into v_strict, v_vkeys, v_editorial
    from public.opportunity_cycle_editorial_state st where st.cycle_id = p_cycle_id;

  if v_h_lkg is not null then
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('key', f.fact_key, 'value', f.fact_value, 'fingerprint', f.fingerprint) order by f.fact_key), '[]'::jsonb)
      into v_prev_facts from public.source_snapshot_facts f where f.snapshot_id = v_h_lkg;
    select coalesce(snap.structured_payload->'ambiguous', '[]'::jsonb)
      into v_prev_ambiguous from public.opportunity_source_snapshots snap where snap.id = v_h_lkg;
  end if;

  select coalesce(pg_catalog.jsonb_agg(d.domain order by d.domain), '[]'::jsonb) into v_domains
    from public.provider_domains d where d.provider_id = v_provider and d.verification_state = 'verified';

  return pg_catalog.jsonb_build_object(
    'cycleStatus', v_cycle.status,
    'providerId', v_provider,
    'providerDomains', v_domains,
    'canonical', pg_catalog.jsonb_build_object(
      'deadline', v_cycle.deadline,
      'opens_on', v_cycle.opens_on,
      'application_url', v_cycle.application_url,
      'status', case when v_cycle.status = 'live' then 'open' else 'closed' end
    ),
    'strictVerified', coalesce(v_strict, false),
    'verifiedFactKeys', to_jsonb(coalesce(v_vkeys, '{}'::text[])),
    'editorialState', v_editorial,
    'health', case when not v_found_health then null else pg_catalog.jsonb_build_object('state', coalesce(v_h_state, 'healthy'), 'consecutiveFailures', v_h_failures) end,
    'lastKnownGoodSnapshotId', v_h_lkg,
    'previousFacts', v_prev_facts,
    'previousAmbiguous', v_prev_ambiguous
  );
end;
$$;

create or replace function public.source_record_recheck(
  p_cycle_id text,
  p_url text,
  p_normalized_url text,
  p_content_hash text,
  p_http_status integer,
  p_available boolean,
  p_final_url text,
  p_redirect_scope text,
  p_health_state text,
  p_facts jsonb,
  p_changes jsonb,
  p_structured jsonb,
  p_extractor_version text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_obs jsonb;
  v_source_id bigint;
  v_snapshot_id bigint;
  v_content_changed boolean;
  v_old_health text;
  v_old_lkg bigint;
  v_old_stale timestamptz;
  v_failures integer;
  v_now timestamptz := pg_catalog.now();
  v_f jsonb;
  v_c jsonb;
  v_strict boolean;
  v_verified text[];
  v_change_id bigint;
  v_change_ids bigint[] := '{}';
  v_flag_ids bigint[] := '{}';
  v_flag_id bigint;
  v_events text[] := '{}';
  v_material_keys text[] := '{}';
  v_material_kinds text[] := '{}';
  v_fact text;
  v_mat text;
  v_state_after text;
  v_aff jsonb;
begin
  if p_redirect_scope is null or p_redirect_scope not in ('none','same_site_temporary','same_site_permanent','cross_site') then
    raise exception 'unsupported redirect scope %', p_redirect_scope;
  end if;
  if p_health_state is null or p_health_state not in ('healthy','degraded','unavailable','restored','redirected','replaced') then
    raise exception 'unsupported health state % (expired is set only by source_mark_expired)', p_health_state;
  end if;
  if p_final_url is not null and p_final_url !~* '^https?://' then
    raise exception 'final URL must be http(s)';
  end if;
  if p_facts is null or pg_catalog.jsonb_typeof(p_facts) <> 'array' then raise exception 'facts must be a json array'; end if;
  if p_changes is null or pg_catalog.jsonb_typeof(p_changes) <> 'array' then raise exception 'changes must be a json array'; end if;
  if not p_available and (pg_catalog.jsonb_array_length(p_facts) > 0 or pg_catalog.jsonb_array_length(p_changes) > 0) then
    raise exception 'an unavailable observation cannot carry facts or changes';
  end if;
  if p_redirect_scope = 'cross_site' and p_available then
    raise exception 'a cross-site redirect is never an accepted observation';
  end if;

  -- 1. The observation itself, by the existing M3 wrapper (0037). Same transaction: any later failure rolls it back.
  v_obs := public.m3_observe_source(p_cycle_id, p_url, p_normalized_url, p_content_hash, p_http_status, p_available, coalesce(p_structured, '{}'::jsonb), p_extractor_version);
  v_source_id := (v_obs->>'sourceId')::bigint;
  v_snapshot_id := (v_obs->>'snapshotId')::bigint;
  v_content_changed := coalesce((v_obs->>'changed')::boolean, false);

  select h.health_state, h.last_known_good_snapshot_id, h.stale_since into v_old_health, v_old_lkg, v_old_stale
    from public.source_health h where h.source_id = v_source_id for update;
  v_old_health := coalesce(v_old_health, 'healthy');

  select count(*) into v_failures from public.opportunity_source_snapshots s
   where s.source_id = v_source_id and s.id > coalesce((select max(a.id) from public.opportunity_source_snapshots a where a.source_id = v_source_id and a.available), 0);

  -- 2. The database refuses a health state its own counters and the redirect scope do not support.
  if not (case p_health_state
    when 'healthy'     then p_available and p_redirect_scope = 'none' and v_old_health not in ('unavailable','expired')
    when 'restored'    then p_available and p_redirect_scope = 'none' and v_old_health in ('unavailable','expired')
    when 'degraded'    then not p_available and p_redirect_scope = 'none' and v_failures between 1 and 2
    when 'unavailable' then not p_available and p_redirect_scope = 'none' and v_failures >= 3
    when 'redirected'  then (p_available and p_redirect_scope = 'same_site_temporary') or (not p_available and p_redirect_scope = 'cross_site')
    when 'replaced'    then p_available and p_redirect_scope = 'same_site_permanent'
    else false end) then
    raise exception 'health state % is not supported by this observation (available %, redirect %, failures %, previous %)', p_health_state, p_available, p_redirect_scope, v_failures, v_old_health;
  end if;

  -- 3. Health row. The last-known-good pointer moves only on an accepted, readable observation.
  insert into public.source_health as h (source_id, health_state, consecutive_failures, last_success_at, last_failure_at, last_http_status,
      last_known_good_snapshot_id, last_known_good_at, stale_since, redirect_scope, final_url, state_changed_at, updated_at)
  values (v_source_id, p_health_state, v_failures,
      case when p_available then v_now end, case when not p_available then v_now end, p_http_status,
      case when p_available then v_snapshot_id end, case when p_available then v_now end,
      case when not p_available then v_now end, p_redirect_scope, p_final_url, v_now, v_now)
  on conflict (source_id) do update set
      health_state = excluded.health_state,
      consecutive_failures = excluded.consecutive_failures,
      last_success_at = coalesce(excluded.last_success_at, h.last_success_at),
      last_failure_at = coalesce(excluded.last_failure_at, h.last_failure_at),
      last_http_status = excluded.last_http_status,
      last_known_good_snapshot_id = coalesce(excluded.last_known_good_snapshot_id, h.last_known_good_snapshot_id),
      last_known_good_at = coalesce(excluded.last_known_good_at, h.last_known_good_at),
      stale_since = case when p_available then null else coalesce(h.stale_since, excluded.stale_since) end,
      redirect_scope = excluded.redirect_scope,
      final_url = excluded.final_url,
      state_changed_at = case when h.health_state is distinct from excluded.health_state then v_now else h.state_changed_at end,
      updated_at = v_now;

  -- Mirror a cross-site redirect on the M3 source status (M3 invalidates strict verification itself when needed).
  if p_redirect_scope = 'cross_site' then
    perform private.m3_update_source_health(v_source_id, 'redirected', v_now, null);
  end if;

  -- 4. Health events derived from the transition, once per transition.
  if p_health_state = 'degraded' and v_old_health <> 'degraded' then v_events := pg_catalog.array_append(v_events, 'degraded'::text); end if;
  if p_health_state = 'unavailable' and v_old_health <> 'unavailable' then v_events := pg_catalog.array_append(v_events, 'source_unavailable'::text); end if;
  if p_health_state = 'restored' then v_events := pg_catalog.array_append(v_events, 'source_restored'::text); end if;
  if p_health_state = 'redirected' and v_old_health <> 'redirected' then v_events := pg_catalog.array_append(v_events, 'redirected'::text); end if;
  if p_health_state = 'replaced' and v_old_health <> 'replaced' then v_events := pg_catalog.array_append(v_events, 'replaced'::text); end if;

  -- 5. Observed facts (observations only), then changes.
  if p_available then
    for v_f in select * from pg_catalog.jsonb_array_elements(p_facts) loop
      insert into public.source_snapshot_facts (snapshot_id, source_id, cycle_id, fact_key, fact_value, fingerprint, evidence_method, snippet, extractor_version)
      values (v_snapshot_id, v_source_id, p_cycle_id, v_f->>'key', v_f->'value', v_f->>'fingerprint', v_f->>'method', left(v_f->>'snippet', 400), p_extractor_version);
    end loop;

    select st.strict_verified, st.verified_fact_keys into v_strict, v_verified
      from public.opportunity_cycle_editorial_state st where st.cycle_id = p_cycle_id;
    v_strict := coalesce(v_strict, false);
    v_verified := coalesce(v_verified, '{}'::text[]);

    for v_c in select * from pg_catalog.jsonb_array_elements(p_changes) loop
      if (v_c->>'fact_key') not in ('status','opens_on','deadline','application_url') then
        raise exception 'unsupported changed fact %', v_c->>'fact_key';
      end if;
      v_mat := v_c->>'materiality';
      if v_mat is null or v_mat not in ('minor','material','critical') then
        raise exception 'unsupported materiality %', v_mat;
      end if;
      if (v_c->>'change_type') not in ('deadline','opened','closed','application_url','other') then
        raise exception 'unsupported change type %', v_c->>'change_type';
      end if;
      v_aff := coalesce(v_c->'affected_fact_keys', '[]'::jsonb);
      if pg_catalog.jsonb_typeof(v_aff) <> 'array' then raise exception 'affected_fact_keys must be an array'; end if;

      if v_strict and (v_c->>'fact_key') = any(v_verified) and v_mat in ('material','critical') then
        -- The change contradicts a fact the current strict verification rests on: M3 demotes it, and only then.
        v_change_id := private.m3_record_change(p_cycle_id, v_source_id, v_old_lkg, v_snapshot_id, v_c->>'fact_key', v_c->'old_value', v_c->'new_value', v_c->>'change_type', v_mat);
      else
        insert into public.opportunity_change_events (cycle_id, source_id, before_snapshot_id, after_snapshot_id, fact_key, old_value, new_value, change_type, materiality)
        values (p_cycle_id, v_source_id, v_old_lkg, v_snapshot_id, v_c->>'fact_key', v_c->'old_value', v_c->'new_value', v_c->>'change_type', v_mat)
        returning id into v_change_id;
      end if;
      v_change_ids := v_change_ids || v_change_id;

      if v_mat in ('material','critical') then
        v_material_keys := v_material_keys || (v_c->>'fact_key');
        v_material_kinds := v_material_kinds || coalesce(v_c->>'kind', v_c->>'change_type');
        -- Fact-level review: only the facts the rule names. Every other fact stays as it was.
        for v_fact in select pg_catalog.jsonb_array_elements_text(v_aff) loop
          if v_fact not in ('status','opens_on','deadline','application_url') then
            raise exception 'unsupported affected fact %', v_fact;
          end if;
          if not exists (select 1 from public.source_fact_flags f where f.cycle_id = p_cycle_id and f.fact_key = v_fact and f.flag_state = 'open' and f.reason = left(coalesce(v_c->>'reason', v_c->>'kind', 'source change'), 300)) then
            insert into public.source_fact_flags (cycle_id, fact_key, reason, source_id, change_event_id)
            values (p_cycle_id, v_fact, left(coalesce(v_c->>'reason', v_c->>'kind', 'source change'), 300), v_source_id, v_change_id)
            returning id into v_flag_id;
            v_flag_ids := v_flag_ids || v_flag_id;
          end if;
        end loop;
      end if;
    end loop;

    if pg_catalog.cardinality(v_material_keys) > 0 then
      v_events := pg_catalog.array_append(v_events, 'material_change'::text);
    else
      v_events := pg_catalog.array_append(v_events, 'no_meaningful_change'::text);
    end if;
  end if;

  insert into public.source_events (source_id, cycle_id, event_type, snapshot_id, detail)
  select v_source_id, p_cycle_id, e, v_snapshot_id,
         case e
           when 'material_change' then pg_catalog.jsonb_build_object('factKeys', to_jsonb(v_material_keys), 'kinds', to_jsonb(v_material_kinds), 'changeEventIds', to_jsonb(v_change_ids))
           when 'no_meaningful_change' then pg_catalog.jsonb_build_object('contentChanged', v_content_changed)
           when 'redirected' then pg_catalog.jsonb_build_object('finalUrl', p_final_url, 'scope', p_redirect_scope)
           when 'replaced' then pg_catalog.jsonb_build_object('finalUrl', p_final_url)
           when 'source_unavailable' then pg_catalog.jsonb_build_object('consecutiveFailures', v_failures, 'httpStatus', p_http_status, 'lastKnownGoodSnapshotId', v_old_lkg)
           when 'degraded' then pg_catalog.jsonb_build_object('consecutiveFailures', v_failures, 'httpStatus', p_http_status)
           else '{}'::jsonb
         end
  from pg_catalog.unnest(v_events) as e;

  select st.editorial_state into v_state_after from public.opportunity_cycle_editorial_state st where st.cycle_id = p_cycle_id;

  return pg_catalog.jsonb_build_object(
    'sourceId', v_source_id,
    'snapshotId', v_snapshot_id,
    'contentChanged', v_content_changed,
    'healthState', p_health_state,
    'consecutiveFailures', v_failures,
    'events', to_jsonb(v_events),
    'changeEventIds', to_jsonb(v_change_ids),
    'flagIds', to_jsonb(v_flag_ids),
    'editorialState', v_state_after
  );
end;
$$;

create or replace function public.source_mark_expired(p_limit integer default 200)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r record;
  n integer := 0;
begin
  if p_limit is null or p_limit < 1 or p_limit > 2000 then raise exception 'limit must be between 1 and 2000'; end if;
  for r in
    select s.id as source_id, s.cycle_id
    from public.opportunity_sources s
    join public.opportunity_cycles c on c.id = s.cycle_id
    left join public.source_health h on h.source_id = s.id
    where c.status <> 'live' and coalesce(h.health_state, 'healthy') <> 'expired'
    order by s.id
    limit p_limit
  loop
    insert into public.source_health as h (source_id, health_state, state_changed_at, updated_at)
    values (r.source_id, 'expired', pg_catalog.now(), pg_catalog.now())
    on conflict (source_id) do update set health_state = 'expired', state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now();
    insert into public.source_events (source_id, cycle_id, event_type, detail)
    values (r.source_id, r.cycle_id, 'expired', pg_catalog.jsonb_build_object('reason', 'cycle is no longer live'));
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.source_recheck_context(text,text) from public, anon, authenticated;
revoke all on function public.source_record_recheck(text,text,text,text,integer,boolean,text,text,text,jsonb,jsonb,jsonb,text) from public, anon, authenticated;
revoke all on function public.source_mark_expired(integer) from public, anon, authenticated;
grant execute on function public.source_recheck_context(text,text) to service_role;
grant execute on function public.source_record_recheck(text,text,text,text,integer,boolean,text,text,text,jsonb,jsonb,jsonb,text) to service_role;
grant execute on function public.source_mark_expired(integer) to service_role;
