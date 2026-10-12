-- M3 projection-exit consistency.
-- Leaving strict verification or recovering from SOURCE_UNAVAILABLE must not leave the M2 cycle row
-- advertising a stale strict/exception verification state.

create or replace function private.m3_transition_cycle(
  p_cycle_id text,
  p_to_state text,
  p_actor_type text,
  p_actor_ref text default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_from text;
  v_strict boolean;
begin
  select s.editorial_state, s.strict_verified into v_from, v_strict
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_from is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;
  if p_to_state = 'verified' then
    raise exception 'Use private.m3_verify_cycle for strict verification';
  end if;
  if p_to_state = 'published' and not v_strict then
    raise exception 'Publication transition requires prior strict verification';
  end if;
  if not private.m3_editorial_transition_allowed(v_from, p_to_state) then
    raise exception 'Invalid M3 editorial transition % -> %', v_from, p_to_state;
  end if;

  update public.opportunity_cycle_editorial_state
  set editorial_state = p_to_state,
      strict_verified = case when p_to_state in ('published','monitored') then strict_verified else false end,
      reverify_reason = case when p_to_state = 'reverify_required' then coalesce(p_reason, reverify_reason) else reverify_reason end,
      last_reviewed_at = case when p_actor_type = 'editorial' then pg_catalog.now() else last_reviewed_at end,
      updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  if p_to_state = 'reverify_required' then
    update public.opportunity_cycles
    set verification_state = 'needs_review', change_state = 'review_required', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'source_unavailable' then
    update public.opportunity_cycles
    set verification_state = 'source_unavailable', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'invalid' then
    update public.opportunity_cycles
    set verification_state = 'invalid', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state = 'scam' then
    update public.opportunity_cycles
    set verification_state = 'scam', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif p_to_state in ('closed','withdrawn') then
    update public.opportunity_cycles
    set verification_state = 'unverified', change_state = 'unchanged', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  elsif v_from = 'source_unavailable' and p_to_state in ('source_captured','editorial_review') then
    update public.opportunity_cycles
    set verification_state = 'unverified', change_state = 'unknown', updated_at = pg_catalog.now()
    where id = p_cycle_id;
  end if;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_from, p_to_state, 'transition', p_actor_type, p_actor_ref, p_reason);
end;
$$;

revoke all on function private.m3_transition_cycle(text,text,text,text,text) from public, anon, authenticated;
grant execute on function private.m3_transition_cycle(text,text,text,text,text) to service_role;
