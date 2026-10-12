-- M3 integration hardening against the existing M2 collector projection.
-- The M2 collector intentionally rewrites opportunity_cycles.verification_state from legacy
-- `lastVerified` freshness on each refresh. Once an M3 editorial projection exists, that legacy
-- refresh must not silently downgrade strict verification or erase re-verification state.

create or replace function private.m3_protect_cycle_verification_projection()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_editorial_state text;
  v_strict_verified boolean;
begin
  select s.editorial_state, s.strict_verified
    into v_editorial_state, v_strict_verified
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = new.id;

  if not found then
    return new;
  end if;

  if v_strict_verified then
    new.verification_state := 'verified';
    new.change_state := 'unchanged';
  elsif v_editorial_state = 'reverify_required' then
    new.verification_state := 'needs_review';
    new.change_state := 'review_required';
  elsif v_editorial_state = 'source_unavailable' then
    new.verification_state := 'source_unavailable';
  elsif v_editorial_state = 'invalid' then
    new.verification_state := 'invalid';
  elsif v_editorial_state = 'scam' then
    new.verification_state := 'scam';
  end if;

  return new;
end;
$$;

revoke all on function private.m3_protect_cycle_verification_projection() from public, anon, authenticated;

drop trigger if exists m3_protect_cycle_verification_projection on public.opportunity_cycles;
create trigger m3_protect_cycle_verification_projection
before update of verification_state, change_state on public.opportunity_cycles
for each row execute function private.m3_protect_cycle_verification_projection();

-- Replace the transition helper so every state outside the strict-verified serving states clears
-- the current strict flag. The previous helper would retain strict_verified when moving to CLOSED,
-- which conflicts with the table invariant and would make VERIFIED -> CLOSED fail.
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
begin
  select s.editorial_state into v_from
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_from is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;
  if p_to_state = 'verified' then
    raise exception 'Use private.m3_verify_cycle for strict verification';
  end if;
  if not private.m3_editorial_transition_allowed(v_from, p_to_state) then
    raise exception 'Invalid M3 editorial transition % -> %', v_from, p_to_state;
  end if;

  update public.opportunity_cycle_editorial_state
  set editorial_state = p_to_state,
      strict_verified = case
        when p_to_state in ('published','monitored') then strict_verified
        else false
      end,
      reverify_reason = case
        when p_to_state = 'reverify_required' then coalesce(p_reason, reverify_reason)
        else reverify_reason
      end,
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
  end if;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_from, p_to_state, 'transition', p_actor_type, p_actor_ref, p_reason);
end;
$$;

revoke all on function private.m3_transition_cycle(text,text,text,text,text) from public, anon, authenticated;
grant execute on function private.m3_transition_cycle(text,text,text,text,text) to service_role;
