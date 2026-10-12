-- M3 adversarial-review hardening.
-- 1. Source dedupe must not be defeated by nullable scope columns.
-- 2. Append-only corrections supersede prior evidence for current verification without deleting history.
-- 3. Materiality is derived server-side; callers cannot downgrade consequential changes.
-- 4. Change recording requires an initialized editorial-state projection.

create unique index if not exists opportunity_sources_scope_url_uq
on public.opportunity_sources (
  normalized_url,
  coalesce(provider_id, ''),
  coalesce(programme_id, ''),
  coalesce(cycle_id, '')
);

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
begin
  if p_required_facts is null or pg_catalog.array_length(p_required_facts, 1) is null then
    raise exception 'Strict verification requires explicit consequential facts';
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
          select 1 from public.opportunity_fact_evidence correction
          where correction.correction_of_id = e.id
        )
    ) then
      raise exception 'Unresolved evidence conflict for %', v_fact;
    end if;

    if not exists (
      select 1
      from public.opportunity_fact_evidence e
      join public.opportunity_sources s on s.id = e.source_id
      where e.cycle_id = p_cycle_id
        and e.fact_key = v_fact
        and e.evidence_status = 'supported'
        and e.review_state = 'verified'
        and e.verified_at is not null
        and s.tier <= 2
        and s.status = 'active'
        and not exists (
          select 1 from public.opportunity_fact_evidence correction
          where correction.correction_of_id = e.id
        )
    ) then
      raise exception 'Missing reviewed official evidence for %', v_fact;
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

create or replace function private.m3_record_change(
  p_cycle_id text,
  p_source_id bigint,
  p_before_snapshot_id bigint,
  p_after_snapshot_id bigint,
  p_fact_key text,
  p_old_value jsonb,
  p_new_value jsonb,
  p_change_type text,
  p_materiality text
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_change_id bigint;
  v_from text;
  v_materiality text;
  v_new_status text;
begin
  select editorial_state into v_from
  from public.opportunity_cycle_editorial_state
  where cycle_id = p_cycle_id
  for update;

  if v_from is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;

  v_new_status := lower(trim(both '"' from coalesce(p_new_value::text, '')));
  v_materiality := case
    when p_old_value is not distinct from p_new_value then 'none'
    when p_fact_key = 'status' and (p_change_type = 'suspended' or v_new_status in ('withdrawn','suspended','invalid','scam')) then 'critical'
    when p_fact_key = any(array[
      'status','opens_on','deadline','funding','eligibility','requirements','language_requirements','application_url','official_url'
    ]) then 'material'
    when p_materiality in ('none','minor','material','critical') then p_materiality
    else 'minor'
  end;

  insert into public.opportunity_change_events(
    cycle_id, source_id, before_snapshot_id, after_snapshot_id, fact_key,
    old_value, new_value, change_type, materiality
  ) values (
    p_cycle_id, p_source_id, p_before_snapshot_id, p_after_snapshot_id, p_fact_key,
    p_old_value, p_new_value, p_change_type, v_materiality
  ) returning id into v_change_id;

  if v_materiality in ('material','critical') then
    update public.opportunity_cycle_editorial_state
    set editorial_state = 'reverify_required', strict_verified = false,
        last_material_change_at = pg_catalog.now(),
        reverify_reason = 'material_change:' || p_fact_key,
        updated_at = pg_catalog.now()
    where cycle_id = p_cycle_id;

    update public.opportunity_cycles
    set verification_state = 'needs_review', change_state = 'review_required', updated_at = pg_catalog.now()
    where id = p_cycle_id;

    insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, reason, evidence_refs)
    values (
      p_cycle_id, v_from, 'reverify_required', 'reverification', 'system',
      'Material source change requires editorial re-verification',
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('change_event_id', v_change_id))
    );
  end if;

  return v_change_id;
end;
$$;

revoke all on function private.m3_verify_cycle(text,text[],text,text) from public, anon, authenticated;
revoke all on function private.m3_record_change(text,bigint,bigint,bigint,text,jsonb,jsonb,text,text) from public, anon, authenticated;
grant execute on function private.m3_verify_cycle(text,text[],text,text) to service_role;
grant execute on function private.m3_record_change(text,bigint,bigint,bigint,text,jsonb,jsonb,text,text) to service_role;
