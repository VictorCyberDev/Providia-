-- M3 verification-basis invalidation.
-- Strict verification must not survive a correction/contradiction of the exact evidence used to grant it.
-- Source-health invalidation is also narrowed to sources actually referenced by the latest strict verification event.

create or replace function private.m3_latest_verification_uses_evidence(
  p_cycle_id text,
  p_evidence_id bigint
)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select coalesce((
    select exists (
      select 1
      from pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(ev.evidence_refs) = 'array' then ev.evidence_refs else '[]'::jsonb end
      ) ref
      where case
        when (ref->>'evidence_id') ~ '^[0-9]+$' then (ref->>'evidence_id')::bigint
        else null
      end = p_evidence_id
    )
    from public.opportunity_editorial_events ev
    where ev.cycle_id = p_cycle_id
      and ev.event_type = 'verification'
      and ev.to_state = 'verified'
    order by ev.created_at desc, ev.id desc
    limit 1
  ), false);
$$;

revoke all on function private.m3_latest_verification_uses_evidence(text,bigint) from public, anon, authenticated;
grant execute on function private.m3_latest_verification_uses_evidence(text,bigint) to service_role;

create or replace function private.m3_record_fact_evidence(
  p_cycle_id text,
  p_fact_key text,
  p_fact_value jsonb,
  p_source_id bigint,
  p_snapshot_id bigint,
  p_evidence_status text default 'supported',
  p_review_state text default 'unreviewed',
  p_actor_ref text default null,
  p_reason text default null,
  p_correction_of_id bigint default null
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_state text;
  v_event_id bigint;
  v_evidence_id bigint;
  v_strict boolean;
  v_verified_fact_keys text[];
  v_basis_changed boolean := false;
  v_conflict_on_verified_fact boolean := false;
begin
  if p_review_state not in ('unreviewed','reviewed','verified','reverify_required','rejected') then
    raise exception 'Unsupported evidence review state %', p_review_state;
  end if;
  if p_evidence_status not in ('supported','conflicting','superseded','withdrawn','unresolved') then
    raise exception 'Unsupported evidence status %', p_evidence_status;
  end if;
  if p_review_state = 'verified' and p_evidence_status <> 'supported' then
    raise exception 'Verified fact evidence must be supported';
  end if;
  if p_review_state <> 'unreviewed' and nullif(pg_catalog.btrim(p_actor_ref), '') is null then
    raise exception 'Reviewed fact evidence requires an editorial actor reference';
  end if;

  select s.editorial_state, s.strict_verified, s.verified_fact_keys
    into v_state, v_strict, v_verified_fact_keys
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id
  for update;

  if v_state is null then
    raise exception 'Missing M3 editorial state for cycle %', p_cycle_id;
  end if;

  if p_review_state <> 'unreviewed' then
    insert into public.opportunity_editorial_events(
      cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason, evidence_refs
    ) values (
      p_cycle_id,
      v_state,
      v_state,
      case when p_correction_of_id is null then 'review' else 'correction' end,
      'editorial',
      p_actor_ref,
      p_reason,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'fact_key', p_fact_key,
        'source_id', p_source_id,
        'snapshot_id', p_snapshot_id,
        'correction_of_id', p_correction_of_id
      ))
    ) returning id into v_event_id;
  end if;

  insert into public.opportunity_fact_evidence(
    cycle_id, fact_key, fact_value, fact_hash, source_id, snapshot_id,
    evidence_status, review_state, verified_at, correction_of_id, editorial_event_id
  ) values (
    p_cycle_id,
    p_fact_key,
    p_fact_value,
    private.m3_fact_hash(p_fact_value),
    p_source_id,
    p_snapshot_id,
    p_evidence_status,
    p_review_state,
    case when p_review_state = 'verified' then pg_catalog.now() else null end,
    p_correction_of_id,
    v_event_id
  ) returning id into v_evidence_id;

  if v_strict then
    v_basis_changed := p_correction_of_id is not null
      and private.m3_latest_verification_uses_evidence(p_cycle_id, p_correction_of_id);

    v_conflict_on_verified_fact := p_fact_key = any(coalesce(v_verified_fact_keys, '{}'::text[]))
      and p_evidence_status in ('conflicting','withdrawn','unresolved')
      and p_review_state <> 'rejected';

    if v_basis_changed or v_conflict_on_verified_fact then
      perform private.m3_transition_cycle(
        p_cycle_id,
        'reverify_required',
        'system',
        null,
        case
          when v_basis_changed then 'Verification-basis evidence was corrected: evidence_id=' || p_correction_of_id::text
          else 'New unresolved evidence affects a verified fact: ' || p_fact_key
        end
      );
    end if;
  end if;

  return v_evidence_id;
end;
$$;

revoke all on function private.m3_record_fact_evidence(text,text,jsonb,bigint,bigint,text,text,text,text,bigint) from public, anon, authenticated;
grant execute on function private.m3_record_fact_evidence(text,text,jsonb,bigint,bigint,text,text,text,text,bigint) to service_role;

create or replace function private.m3_update_source_health(
  p_source_id bigint,
  p_status text,
  p_checked_at timestamptz default null,
  p_available_at timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_old_status text;
  v_cycle_id text;
  v_checked_at timestamptz := coalesce(p_checked_at, pg_catalog.now());
begin
  if p_status not in ('active','unavailable','redirected','retired') then
    raise exception 'Unsupported source status %', p_status;
  end if;

  select s.status into v_old_status
  from public.opportunity_sources s
  where s.id = p_source_id
  for update;
  if v_old_status is null then
    raise exception 'Unknown source %', p_source_id;
  end if;

  update public.opportunity_sources
  set status = p_status,
      last_checked_at = v_checked_at,
      last_available_at = case
        when p_status = 'active' then coalesce(p_available_at, v_checked_at)
        else last_available_at
      end,
      updated_at = pg_catalog.now()
  where id = p_source_id;

  if v_old_status = 'active' and p_status <> 'active' then
    for v_cycle_id in
      select distinct st.cycle_id
      from public.opportunity_cycle_editorial_state st
      join lateral (
        select ev.evidence_refs
        from public.opportunity_editorial_events ev
        where ev.cycle_id = st.cycle_id
          and ev.event_type = 'verification'
          and ev.to_state = 'verified'
        order by ev.created_at desc, ev.id desc
        limit 1
      ) latest on true
      cross join lateral pg_catalog.jsonb_array_elements(
        case when pg_catalog.jsonb_typeof(latest.evidence_refs) = 'array' then latest.evidence_refs else '[]'::jsonb end
      ) ref
      join public.opportunity_fact_evidence e
        on e.id = case
          when (ref->>'evidence_id') ~ '^[0-9]+$' then (ref->>'evidence_id')::bigint
          else null
        end
      where st.strict_verified
        and e.source_id = p_source_id
    loop
      perform private.m3_transition_cycle(
        v_cycle_id,
        'source_unavailable',
        'system',
        null,
        'A source used by the latest strict verification is no longer active (' || p_status || '): source_id=' || p_source_id::text
      );
    end loop;
  end if;

  -- Returning to active changes source health only. Strict verification is never restored automatically.
end;
$$;

revoke all on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) to service_role;
