-- M3 — deterministic editorial transitions, strict verification and material-change invalidation.
-- Server-only. Do not apply to production before explicit M3 closure authorization.

create table if not exists public.opportunity_change_events (
  id bigint generated always as identity primary key,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  source_id bigint references public.opportunity_sources(id) on update cascade on delete restrict,
  before_snapshot_id bigint references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  after_snapshot_id bigint references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  fact_key text not null,
  old_value jsonb,
  new_value jsonb,
  change_type text not null,
  materiality text not null,
  review_state text not null default 'unreviewed',
  detected_at timestamptz not null default now(),
  reviewed_at timestamptz,
  editorial_event_id bigint references public.opportunity_editorial_events(id) on update cascade on delete restrict,
  created_at timestamptz not null default now(),
  constraint opportunity_change_events_fact check (fact_key = any (array[
    'status','opens_on','deadline','funding','eligibility','requirements','language_requirements','application_url','official_url',
    'provider','programme_kind','host_country','levels','fields','destinations'
  ])),
  constraint opportunity_change_events_type check (change_type = any (array[
    'opened','closed','deadline','funding','eligibility','requirements','language','application_url','official_url',
    'source_unavailable','suspended','restored','correction','other'
  ])),
  constraint opportunity_change_events_materiality check (materiality = any (array['none','minor','material','critical'])),
  constraint opportunity_change_events_review check (review_state = any (array['unreviewed','reviewed','accepted','rejected','resolved']))
);

create index if not exists opportunity_change_events_cycle_detected_idx
  on public.opportunity_change_events(cycle_id, detected_at desc);
create index if not exists opportunity_change_events_pending_material_idx
  on public.opportunity_change_events(materiality, detected_at desc)
  where review_state = 'unreviewed' and materiality in ('material','critical');

alter table public.opportunity_change_events enable row level security;
revoke all on public.opportunity_change_events from public, anon, authenticated;
grant select, insert on public.opportunity_change_events to service_role;

grant usage, select on sequence public.opportunity_change_events_id_seq to service_role;

create trigger m3_change_events_append_only
before update or delete on public.opportunity_change_events
for each row execute function private.m3_reject_history_mutation();

create or replace function private.m3_editorial_transition_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = pg_catalog
as $$
  select p_from = p_to or case p_from
    when 'discovered' then p_to = any(array['source_captured','invalid','scam','archived'])
    when 'source_captured' then p_to = any(array['structured','source_unavailable','invalid','archived'])
    when 'structured' then p_to = any(array['editorial_review','source_unavailable','invalid','archived'])
    when 'editorial_review' then p_to = any(array['reverify_required','invalid','scam','source_unavailable'])
    when 'verified' then p_to = any(array['published','monitored','reverify_required','closed','withdrawn','invalid','scam','source_unavailable'])
    when 'published' then p_to = any(array['monitored','reverify_required','closed','withdrawn','invalid','scam','source_unavailable'])
    when 'monitored' then p_to = any(array['reverify_required','closed','withdrawn','invalid','scam','source_unavailable'])
    when 'reverify_required' then p_to = any(array['editorial_review','closed','withdrawn','invalid','scam','source_unavailable'])
    when 'source_unavailable' then p_to = any(array['source_captured','editorial_review','reverify_required','closed','archived'])
    when 'closed' then p_to = any(array['source_captured','reverify_required','archived','withdrawn'])
    when 'withdrawn' then p_to = 'archived'
    when 'invalid' then p_to = 'archived'
    when 'scam' then p_to = 'archived'
    else false
  end;
$$;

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
      strict_verified = case when p_to_state in ('reverify_required','invalid','scam','source_unavailable','withdrawn') then false else strict_verified end,
      reverify_reason = case when p_to_state = 'reverify_required' then coalesce(p_reason, reverify_reason) else reverify_reason end,
      last_reviewed_at = case when p_actor_type = 'editorial' then pg_catalog.now() else last_reviewed_at end,
      updated_at = pg_catalog.now()
  where cycle_id = p_cycle_id;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_from, p_to_state, 'transition', p_actor_type, p_actor_ref, p_reason);
end;
$$;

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
  v_event_id bigint;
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
      select 1 from public.opportunity_fact_evidence e
      where e.cycle_id = p_cycle_id and e.fact_key = v_fact
        and e.evidence_status in ('conflicting','withdrawn','unresolved')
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
    ) then
      raise exception 'Missing reviewed official evidence for %', v_fact;
    end if;
  end loop;

  insert into public.opportunity_editorial_events(cycle_id, from_state, to_state, event_type, actor_type, actor_ref, reason)
  values (p_cycle_id, v_state, 'verified', 'verification', 'editorial', p_actor_ref, p_reason)
  returning id into v_event_id;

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
begin
  insert into public.opportunity_change_events(
    cycle_id, source_id, before_snapshot_id, after_snapshot_id, fact_key,
    old_value, new_value, change_type, materiality
  ) values (
    p_cycle_id, p_source_id, p_before_snapshot_id, p_after_snapshot_id, p_fact_key,
    p_old_value, p_new_value, p_change_type, p_materiality
  ) returning id into v_change_id;

  if p_materiality in ('material','critical') then
    select editorial_state into v_from
    from public.opportunity_cycle_editorial_state
    where cycle_id = p_cycle_id
    for update;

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

revoke all on function private.m3_editorial_transition_allowed(text,text) from public, anon, authenticated;
revoke all on function private.m3_transition_cycle(text,text,text,text,text) from public, anon, authenticated;
revoke all on function private.m3_verify_cycle(text,text[],text,text) from public, anon, authenticated;
revoke all on function private.m3_record_change(text,bigint,bigint,bigint,text,jsonb,jsonb,text,text) from public, anon, authenticated;

grant execute on function private.m3_editorial_transition_allowed(text,text) to service_role;
grant execute on function private.m3_transition_cycle(text,text,text,text,text) to service_role;
grant execute on function private.m3_verify_cycle(text,text[],text,text) to service_role;
grant execute on function private.m3_record_change(text,bigint,bigint,bigint,text,jsonb,jsonb,text,text) to service_role;
