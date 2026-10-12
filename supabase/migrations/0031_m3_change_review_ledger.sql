-- M3 append-only change-review ledger.
-- Detection events remain immutable. Review/resolution is recorded as new history rows instead of
-- mutating opportunity_change_events.review_state, which would contradict the append-only contract.

create table if not exists public.opportunity_change_reviews (
  id bigint generated always as identity primary key,
  change_event_id bigint not null references public.opportunity_change_events(id) on update cascade on delete restrict,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  review_state text not null,
  actor_type text not null,
  actor_ref text,
  reason text,
  editorial_event_id bigint references public.opportunity_editorial_events(id) on update cascade on delete restrict,
  created_at timestamptz not null default now(),
  constraint opportunity_change_reviews_state check (review_state = any (array[
    'reviewed','accepted','rejected','resolved'
  ])),
  constraint opportunity_change_reviews_actor check (actor_type = any (array['system','editorial']))
);

create index if not exists opportunity_change_reviews_event_created_idx
  on public.opportunity_change_reviews(change_event_id, created_at desc, id desc);
create index if not exists opportunity_change_reviews_cycle_created_idx
  on public.opportunity_change_reviews(cycle_id, created_at desc, id desc);

-- The old partial index can never become accurate because detection rows are immutable.
drop index if exists public.opportunity_change_events_pending_material_idx;

alter table public.opportunity_change_reviews enable row level security;
revoke all on public.opportunity_change_reviews from public, anon, authenticated;
revoke insert, update, delete on public.opportunity_change_reviews from service_role;
grant select on public.opportunity_change_reviews to service_role;

create trigger m3_change_reviews_append_only
before update or delete on public.opportunity_change_reviews
for each row execute function private.m3_reject_history_mutation();

create or replace function private.m3_validate_change_review()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
declare
  v_cycle text;
begin
  select c.cycle_id into v_cycle
  from public.opportunity_change_events c
  where c.id = new.change_event_id;

  if v_cycle is null or v_cycle <> new.cycle_id then
    raise exception 'Change review must reference an event from the same cycle';
  end if;

  if new.editorial_event_id is not null then
    select e.cycle_id into v_cycle
    from public.opportunity_editorial_events e
    where e.id = new.editorial_event_id;
    if v_cycle is null or v_cycle <> new.cycle_id then
      raise exception 'Change review editorial event must belong to the same cycle';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function private.m3_validate_change_review() from public, anon, authenticated;
create trigger m3_validate_change_review_before_insert
before insert on public.opportunity_change_reviews
for each row execute function private.m3_validate_change_review();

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
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('change_event_id', p_change_event_id, 'review_state', p_review_state))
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

-- Replace the strict verifier so successful verification appends resolution rows for the material/critical
-- change events covered by the verified fact set. Detection events themselves remain untouched.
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
  v_verification_event_id bigint;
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
  values (p_cycle_id, v_state, 'verified', 'verification', 'editorial', p_actor_ref, p_reason)
  returning id into v_verification_event_id;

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
