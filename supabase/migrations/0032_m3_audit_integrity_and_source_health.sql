-- M3 final audit-integrity and source-health hardening.
-- Enforces server-computed fact hashes, reviewer identity, function-owned fact review, immutable source
-- classification, source-health invalidation, persisted verification basis and terminal change resolution.

create extension if not exists pgcrypto with schema extensions;

alter table public.opportunity_cycle_editorial_state
  add column if not exists verified_fact_keys text[] not null default '{}'::text[];

alter table public.opportunity_editorial_events
  add constraint opportunity_editorial_events_editorial_actor_ref
  check (actor_type <> 'editorial' or nullif(pg_catalog.btrim(actor_ref), '') is not null);

alter table public.opportunity_fact_evidence
  add constraint opportunity_fact_evidence_verified_audit
  check (
    review_state <> 'verified'
    or (evidence_status = 'supported' and editorial_event_id is not null and snapshot_id is not null)
  );

-- Detection events are immutable observations. Mutable-looking review columns from the initial draft are
-- removed; review/resolution lives exclusively in opportunity_change_reviews.
alter table public.opportunity_change_events
  drop column if exists review_state,
  drop column if exists reviewed_at,
  drop column if exists editorial_event_id;

create unique index if not exists opportunity_change_reviews_single_resolution_uq
  on public.opportunity_change_reviews(change_event_id)
  where review_state = 'resolved';

create or replace function private.m3_fact_hash(p_value jsonb)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select pg_catalog.encode(
    extensions.digest(coalesce(p_value, 'null'::jsonb)::text, 'sha256'),
    'hex'
  );
$$;

revoke all on function private.m3_fact_hash(jsonb) from public, anon, authenticated;
grant execute on function private.m3_fact_hash(jsonb) to service_role;

create or replace function private.m3_set_fact_hash()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.fact_hash := private.m3_fact_hash(new.fact_value);
  return new;
end;
$$;

revoke all on function private.m3_set_fact_hash() from public, anon, authenticated;
drop trigger if exists m3_set_fact_hash_before_insert on public.opportunity_fact_evidence;
create trigger m3_set_fact_hash_before_insert
before insert on public.opportunity_fact_evidence
for each row execute function private.m3_set_fact_hash();

-- Source identity and evidence-quality classification are immutable. Redirects/classification corrections
-- create a new source row and retire the old one; this prevents old evidence from silently gaining a higher tier.
create or replace function private.m3_protect_source_identity()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if new.url is distinct from old.url
     or new.normalized_url is distinct from old.normalized_url
     or new.source_type is distinct from old.source_type
     or new.tier is distinct from old.tier
     or new.is_official is distinct from old.is_official
     or new.provider_id is distinct from old.provider_id
     or new.programme_id is distinct from old.programme_id
     or new.cycle_id is distinct from old.cycle_id then
    raise exception 'M3 source identity/classification is immutable; create a replacement source and retire this one';
  end if;
  return new;
end;
$$;

revoke all on function private.m3_protect_source_identity() from public, anon, authenticated;
drop trigger if exists m3_protect_source_identity_before_update on public.opportunity_sources;
create trigger m3_protect_source_identity_before_update
before update of url, normalized_url, source_type, tier, is_official, provider_id, programme_id, cycle_id
on public.opportunity_sources
for each row execute function private.m3_protect_source_identity();

-- Event/evidence writes with editorial meaning are function-owned. Raw client/server code cannot forge
-- a verified evidence row or free-form editorial event while using service_role.
revoke insert on public.opportunity_editorial_events from service_role;
grant select on public.opportunity_editorial_events to service_role;
revoke insert on public.opportunity_fact_evidence from service_role;
grant select on public.opportunity_fact_evidence to service_role;
revoke update on public.opportunity_sources from service_role;
grant select, insert on public.opportunity_sources to service_role;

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

  select s.editorial_state into v_state
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = p_cycle_id;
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

  return v_evidence_id;
end;
$$;

revoke all on function private.m3_record_fact_evidence(text,text,jsonb,bigint,bigint,text,text,text,text,bigint) from public, anon, authenticated;
grant execute on function private.m3_record_fact_evidence(text,text,jsonb,bigint,bigint,text,text,text,text,bigint) to service_role;

create or replace function private.m3_review_change(
  p_change_event_id bigint,
  p_review_state text,
  p_actor_ref text,
  p_reason text default null
)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_cycle_id text;
  v_review_id bigint;
  v_editorial_event_id bigint;
begin
  if p_review_state not in ('reviewed','accepted','rejected') then
    raise exception 'Manual change review state must be reviewed, accepted or rejected';
  end if;
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null then
    raise exception 'Manual change review requires an editorial actor reference';
  end if;
  if exists (
    select 1 from public.opportunity_change_reviews r
    where r.change_event_id = p_change_event_id and r.review_state = 'resolved'
  ) then
    raise exception 'Resolved change events are terminal';
  end if;

  select c.cycle_id into v_cycle_id
  from public.opportunity_change_events c
  where c.id = p_change_event_id;
  if v_cycle_id is null then
    raise exception 'Unknown change event %', p_change_event_id;
  end if;

  insert into public.opportunity_editorial_events(
    cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason, evidence_refs
  )
  select
    v_cycle_id,
    s.editorial_state,
    s.editorial_state,
    'review',
    'editorial',
    p_actor_ref,
    p_reason,
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'change_event_id', p_change_event_id,
      'review_state', p_review_state
    ))
  from public.opportunity_cycle_editorial_state s
  where s.cycle_id = v_cycle_id
  returning id into v_editorial_event_id;

  if v_editorial_event_id is null then
    raise exception 'Missing M3 editorial state for cycle %', v_cycle_id;
  end if;

  insert into public.opportunity_change_reviews(
    change_event_id, cycle_id, review_state, actor_type, actor_ref, reason, editorial_event_id
  ) values (
    p_change_event_id, v_cycle_id, p_review_state, 'editorial', p_actor_ref, p_reason, v_editorial_event_id
  ) returning id into v_review_id;

  return v_review_id;
end;
$$;

revoke all on function private.m3_review_change(bigint,text,text,text) from public, anon, authenticated;
grant execute on function private.m3_review_change(bigint,text,text,text) to service_role;

-- Final strict verifier: caller cannot under-specify minimum facts, evidence must be current and available,
-- the exact evidence IDs used are recorded, successful verification resolves covered material changes,
-- and the verified fact set is persisted for later source-health invalidation.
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
  v_evidence_id bigint;
  v_evidence_refs jsonb := '[]'::jsonb;
  v_verification_event_id bigint;
begin
  if p_required_facts is null or pg_catalog.array_length(p_required_facts, 1) is null then
    raise exception 'Strict verification requires explicit consequential facts';
  end if;
  if nullif(pg_catalog.btrim(p_actor_ref), '') is null then
    raise exception 'Strict verification requires an editorial actor reference';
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

    v_evidence_id := null;
    select e.id into v_evidence_id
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
    order by snap.fetched_at desc, e.id desc
    limit 1;

    if v_evidence_id is null then
      if v_latest_change_at is null then
        raise exception 'Missing reviewed official evidence snapshot for %', v_fact;
      else
        raise exception 'Missing post-change reviewed official evidence snapshot for %', v_fact;
      end if;
    end if;

    v_evidence_refs := v_evidence_refs || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('fact_key', v_fact, 'evidence_id', v_evidence_id)
    );
  end loop;

  insert into public.opportunity_editorial_events(
    cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason, evidence_refs
  ) values (
    p_cycle_id, v_state, 'verified', 'verification', 'editorial', p_actor_ref, p_reason, v_evidence_refs
  ) returning id into v_verification_event_id;

  insert into public.opportunity_change_reviews(
    change_event_id, cycle_id, review_state, actor_type, actor_ref, reason, editorial_event_id
  )
  select
    c.id,
    c.cycle_id,
    'resolved',
    'editorial',
    p_actor_ref,
    coalesce(p_reason, 'Resolved by strict cycle re-verification'),
    v_verification_event_id
  from public.opportunity_change_events c
  where c.cycle_id = p_cycle_id
    and c.fact_key = any(p_required_facts)
    and c.materiality in ('material','critical')
    and not exists (
      select 1
      from public.opportunity_change_reviews r
      where r.change_event_id = c.id and r.review_state = 'resolved'
    );

  update public.opportunity_cycle_editorial_state
  set editorial_state = 'verified',
      strict_verified = true,
      evidence_density = 1,
      verified_fact_keys = (
        select pg_catalog.array_agg(distinct f.fact order by f.fact)
        from pg_catalog.unnest(p_required_facts) as f(fact)
      ),
      verified_at = pg_catalog.now(),
      last_reviewed_at = pg_catalog.now(),
      reverify_reason = null,
      updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  update public.opportunity_cycles
  set verification_state = 'verified', change_state = 'unchanged', updated_at = pg_catalog.now()
  where id = p_cycle_id;
end;
$$;

revoke all on function private.m3_verify_cycle(text,text[],text,text) from public, anon, authenticated;
grant execute on function private.m3_verify_cycle(text,text[],text,text) to service_role;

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

  if v_old_status <> 'unavailable' and p_status = 'unavailable' then
    for v_cycle_id in
      select distinct st.cycle_id
      from public.opportunity_cycle_editorial_state st
      join public.opportunity_fact_evidence e on e.cycle_id = st.cycle_id
      where st.strict_verified
        and e.source_id = p_source_id
        and e.fact_key = any(st.verified_fact_keys)
        and e.evidence_status = 'supported'
        and e.review_state = 'verified'
        and not exists (
          select 1 from public.opportunity_fact_evidence n where n.correction_of_id = e.id
        )
    loop
      perform private.m3_transition_cycle(
        v_cycle_id,
        'source_unavailable',
        'system',
        null,
        'Verified evidence source became unavailable: source_id=' || p_source_id::text
      );
    end loop;
  end if;
end;
$$;

revoke all on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function private.m3_update_source_health(bigint,text,timestamptz,timestamptz) to service_role;
