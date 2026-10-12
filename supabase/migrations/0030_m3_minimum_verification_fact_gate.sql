-- M3 strict-verification completeness gate.
-- A caller may require additional facts, but it may not weaken the minimum consequential facts
-- derived from the cycle projection. This prevents a buggy caller from verifying a cycle by
-- supplying only an easy subset such as deadline.

create or replace function private.m3_minimum_required_facts(p_cycle_id text)
returns text[]
language sql
stable
set search_path = pg_catalog
as $$
  select pg_catalog.array_remove(array[
    'status'::text,
    'deadline'::text,
    'funding'::text,
    'eligibility'::text,
    'requirements'::text,
    'official_url'::text,
    case when c.opens_on is not null then 'opens_on'::text end,
    case when c.application_url is not null then 'application_url'::text end
  ], null)
  from public.opportunity_cycles c
  where c.id = p_cycle_id;
$$;

revoke all on function private.m3_minimum_required_facts(text) from public, anon, authenticated;
grant execute on function private.m3_minimum_required_facts(text) to service_role;

create or replace function private.m3_verify_cycle(
  p_cycle_id text,
  p_required_facts text[],
  p_actor_ref text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_state text;
  v_fact text;
  v_minimum_facts text[];
  v_missing_facts text[];
  v_latest_change_at timestamptz;
  v_latest_after_snapshot_id bigint;
begin
  if p_required_facts is null or pg_catalog.array_length(p_required_facts, 1) is null then
    raise exception 'Strict verification requires explicit consequential facts';
  end if;

  select private.m3_minimum_required_facts(p_cycle_id) into v_minimum_facts;
  if v_minimum_facts is null then
    raise exception 'Unknown opportunity cycle %', p_cycle_id;
  end if;

  select pg_catalog.array_agg(f.fact order by f.fact)
    into v_missing_facts
  from pg_catalog.unnest(v_minimum_facts) as f(fact)
  where not (f.fact = any(p_required_facts));

  if v_missing_facts is not null then
    raise exception 'Strict verification fact set is incomplete; missing %', pg_catalog.array_to_string(v_missing_facts, ',');
  end if;

  select s.editorial_state into v_state
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_state not in ('editorial_review','reverify_required') then
    raise exception 'Cycle % must be in editorial review before verification (current %)', p_cycle_id, v_state;
  end if;

  foreach v_fact in array p_required_facts loop
    if exists (
      select 1
      from public.opportunity_fact_evidence e
      where e.cycle_id = p_cycle_id
        and e.fact_key = v_fact
        and e.evidence_status in ('conflicting','withdrawn','unresolved')
        and not exists (
          select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
        )
    ) then
      raise exception 'Unresolved evidence conflict for %', v_fact;
    end if;

    v_latest_change_at := null;
    v_latest_after_snapshot_id := null;
    select c.detected_at, c.after_snapshot_id
      into v_latest_change_at, v_latest_after_snapshot_id
    from public.opportunity_change_events c
    where c.cycle_id = p_cycle_id
      and c.fact_key = v_fact
      and c.materiality in ('material','critical')
    order by c.detected_at desc, c.id desc
    limit 1;

    if not exists (
      select 1
      from public.opportunity_fact_evidence e
      join public.opportunity_sources s on s.id = e.source_id
      join public.opportunity_source_snapshots snap on snap.id = e.snapshot_id
      where e.cycle_id = p_cycle_id
        and e.fact_key = v_fact
        and e.evidence_status = 'supported'
        and e.review_state = 'verified'
        and e.verified_at is not null
        and s.tier <= 2
        and s.status = 'active'
        and snap.available
        and not exists (
          select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
        )
        and (
          v_latest_change_at is null
          or snap.id = v_latest_after_snapshot_id
          or snap.fetched_at >= v_latest_change_at
        )
    ) then
      if v_latest_change_at is null then
        raise exception 'Missing reviewed official evidence snapshot for %', v_fact;
      else
        raise exception 'Missing post-change reviewed official evidence snapshot for %', v_fact;
      end if;
    end if;
  end loop;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_state, 'verified', 'verification', 'editorial', p_actor_ref, p_reason);

  update public.opportunity_cycle_editorial_state
  set editorial_state = 'verified', strict_verified = true, evidence_density = 1,
      verified_at = pg_catalog.now(), last_reviewed_at = pg_catalog.now(),
      reverify_reason = null, updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  update public.opportunity_cycles
  set verification_state = 'verified', change_state = 'unchanged', updated_at = pg_catalog.now()
  where id = p_cycle_id;
end;
$$;

revoke all on function private.m3_verify_cycle(text,text[],text,text) from public, anon, authenticated;
grant execute on function private.m3_verify_cycle(text,text[],text,text) to service_role;
