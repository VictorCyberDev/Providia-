-- M3 security/integrity gates.
-- Strict verification state and material-change invalidation are function-owned projections, not
-- directly mutable service-role fields. Provenance sources must also belong to the cycle/programme/provider
-- they are used to support.

-- Production currently grants no role USAGE on `private`. M3's trusted server helpers live there,
-- so service_role needs schema name-resolution only. No table privileges are granted by USAGE.
grant usage on schema private to service_role;
revoke usage on schema private from public, anon, authenticated;

-- The current-state projection is mutated only by SECURITY DEFINER transition/verification/change helpers
-- and the initialization trigger. service_role may inspect it but may not bypass those gates.
revoke insert, update on public.opportunity_cycle_editorial_state from service_role;
grant select on public.opportunity_cycle_editorial_state to service_role;

-- Material changes must go through private.m3_record_change so re-verification invalidation is atomic.
revoke insert on public.opportunity_change_events from service_role;
grant select on public.opportunity_change_events to service_role;

create or replace function private.m3_source_applies_to_cycle(p_source_id bigint, p_cycle_id text)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.opportunity_sources s
    join public.opportunity_cycles c on c.id = p_cycle_id
    join public.opportunity_programmes p on p.id = c.programme_id
    where s.id = p_source_id
      and (s.cycle_id is null or s.cycle_id = c.id)
      and (s.programme_id is null or s.programme_id = c.programme_id)
      and (s.provider_id is null or s.provider_id = p.provider_id)
  );
$$;

revoke all on function private.m3_source_applies_to_cycle(bigint,text) from public, anon, authenticated;
grant execute on function private.m3_source_applies_to_cycle(bigint,text) to service_role;

create or replace function private.m3_validate_source_scope()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_programme_id text;
  v_provider_id text;
begin
  if new.cycle_id is not null then
    select c.programme_id, p.provider_id
      into v_programme_id, v_provider_id
    from public.opportunity_cycles c
    join public.opportunity_programmes p on p.id = c.programme_id
    where c.id = new.cycle_id;

    if v_programme_id is null then
      raise exception 'Source cycle does not exist';
    end if;
    if new.programme_id is not null and new.programme_id <> v_programme_id then
      raise exception 'Source programme scope does not match its cycle';
    end if;
    if new.provider_id is not null and new.provider_id <> v_provider_id then
      raise exception 'Source provider scope does not match its cycle';
    end if;
  elsif new.programme_id is not null then
    select p.provider_id into v_provider_id
    from public.opportunity_programmes p
    where p.id = new.programme_id;

    if v_provider_id is null then
      raise exception 'Source programme does not exist';
    end if;
    if new.provider_id is not null and new.provider_id <> v_provider_id then
      raise exception 'Source provider scope does not match its programme';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.m3_validate_source_scope() from public, anon, authenticated;
drop trigger if exists m3_validate_source_scope_before_write on public.opportunity_sources;
create trigger m3_validate_source_scope_before_write
before insert or update of provider_id, programme_id, cycle_id on public.opportunity_sources
for each row execute function private.m3_validate_source_scope();

create or replace function private.m3_validate_fact_evidence()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_cycle text;
  v_fact text;
  v_source bigint;
begin
  if not private.m3_source_applies_to_cycle(new.source_id, new.cycle_id) then
    raise exception 'Evidence source does not apply to this cycle';
  end if;

  if new.snapshot_id is not null then
    select s.source_id into v_source
    from public.opportunity_source_snapshots s
    where s.id = new.snapshot_id;
    if v_source is null or v_source <> new.source_id then
      raise exception 'Evidence snapshot must belong to the same source';
    end if;
  end if;

  if new.correction_of_id is not null then
    select e.cycle_id, e.fact_key into v_cycle, v_fact
    from public.opportunity_fact_evidence e
    where e.id = new.correction_of_id;
    if v_cycle is null or v_cycle <> new.cycle_id or v_fact <> new.fact_key then
      raise exception 'Correction must supersede evidence for the same cycle and fact';
    end if;
  end if;

  if new.editorial_event_id is not null then
    select e.cycle_id into v_cycle
    from public.opportunity_editorial_events e
    where e.id = new.editorial_event_id;
    if v_cycle is null or v_cycle <> new.cycle_id then
      raise exception 'Evidence editorial event must belong to the same cycle';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.m3_validate_fact_evidence() from public, anon, authenticated;

create or replace function private.m3_validate_change_event()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_source bigint;
begin
  if new.source_id is not null and not private.m3_source_applies_to_cycle(new.source_id, new.cycle_id) then
    raise exception 'Change source does not apply to this cycle';
  end if;

  if new.before_snapshot_id is not null then
    select s.source_id into v_source
    from public.opportunity_source_snapshots s
    where s.id = new.before_snapshot_id;
    if new.source_id is null or v_source is null or v_source <> new.source_id then
      raise exception 'Before snapshot must belong to the change source';
    end if;
  end if;

  if new.after_snapshot_id is not null then
    select s.source_id into v_source
    from public.opportunity_source_snapshots s
    where s.id = new.after_snapshot_id;
    if new.source_id is null or v_source is null or v_source <> new.source_id then
      raise exception 'After snapshot must belong to the change source';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.m3_validate_change_event() from public, anon, authenticated;

-- Strengthen the M2 compatibility guard: once an M3 projection exists, `verified` is exclusively
-- owned by strict M3 verification. Legacy collector updates may still write source_confirmed/unverified.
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
  elsif new.verification_state = 'verified' then
    raise exception 'M3 strict verification gate required before setting verification_state=verified';
  end if;

  return new;
end;
$$;

revoke all on function private.m3_protect_cycle_verification_projection() from public, anon, authenticated;
