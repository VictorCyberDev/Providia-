-- 0138_collector_editorial_quarantine
-- Staged on draft PR #34: NOT applied to production until M00 acceptance.
-- Durable quarantine for collector rows, separate from M3 fact-level review evidence.
-- A quarantine removes a listing from public status=live reads; it NEVER deletes
-- the record or users' browser-local applications / statements.
--
-- Release must be independently reviewed and must pass existing M3 strict gate.
-- All transitions are one transaction, event history append-only.
-- Rollback requires explicit editorial reconciliation; do not auto-republish
-- quarantined rows by simply dropping this migration.

alter table public.collected_opportunities
  drop constraint collected_opportunities_status_check;
alter table public.collected_opportunities
  add constraint collected_opportunities_status_check
  check (status = any (array['live','expired','rejected','quarantined']));

create table if not exists public.collector_quarantine_cases (
  slug text primary key references public.collected_opportunities(slug) on update cascade on delete restrict,
  state text not null default 'open' check (state in ('open','cleared')),
  reason_code text not null check (reason_code in ('source_cycle_mismatch','deadline_mismatch','source_unavailable','misleading_claim','other_editorial')),
  opened_by text not null check (length(btrim(opened_by)) between 5 and 120),
  opened_at timestamptz not null default now(),
  opened_evidence_url text not null check (opened_evidence_url ~ '^https://'),
  opened_note text not null check (length(btrim(opened_note)) >= 20),
  cleared_by text,
  cleared_at timestamptz,
  cleared_evidence_url text,
  cleared_note text,
  updated_at timestamptz not null default now(),
  constraint collector_quarantine_case_clearance check (
    (state = 'open' and cleared_by is null and cleared_at is null and cleared_evidence_url is null and cleared_note is null)
    or
    (state = 'cleared' and cleared_by is not null and cleared_at is not null and cleared_evidence_url ~ '^https://' and length(btrim(cleared_note)) >= 20)
  )
);

create table if not exists public.collector_quarantine_events (
  id bigint generated always as identity primary key,
  slug text not null references public.collector_quarantine_cases(slug) on update cascade on delete restrict,
  action text not null check (action in ('quarantined','cleared')),
  actor_ref text not null,
  reason_code text not null,
  note text not null,
  evidence_url text not null,
  status_before text not null,
  status_after text not null,
  record_hash text not null check (record_hash ~ '^[a-f0-9]{32}$'),
  at timestamptz not null default now()
);

create index if not exists collector_quarantine_events_slug_at
  on public.collector_quarantine_events(slug, at desc);

alter table public.collector_quarantine_cases enable row level security;
alter table public.collector_quarantine_events enable row level security;

-- The default Supabase public-schema grants MUST be removed explicitly.
revoke all on public.collector_quarantine_cases from public, anon, authenticated, service_role;
revoke all on public.collector_quarantine_events from public, anon, authenticated, service_role;
grant select on public.collector_quarantine_cases, public.collector_quarantine_events to service_role;
revoke all on sequence public.collector_quarantine_events_id_seq from public, anon, authenticated, service_role;

create trigger collector_quarantine_events_immutable
before update or delete on public.collector_quarantine_events
for each row execute function private.m3_reject_history_mutation();

-- Even a direct status UPDATE must not republish a still-open quarantine.
-- This guard does not interfere with the ordinary live->expired collector job.
create or replace function private.collector_quarantine_status_guard()
returns trigger
language plpgsql security invoker
set search_path = pg_catalog
as $$
declare v_state text;
begin
  if old.status = new.status then return new; end if;
  if old.status = 'quarantined' or new.status = 'quarantined' then
    select state into v_state from public.collector_quarantine_cases where slug = old.slug;
    if new.status = 'quarantined' and v_state is distinct from 'open' then
      raise exception 'collector:quarantine_case_required';
    end if;
    if old.status = 'quarantined' and new.status <> 'quarantined' and v_state is distinct from 'cleared' then
      raise exception 'collector:editorial_clearance_required';
    end if;
  end if;
  return new;
end;
$$;

create trigger collector_quarantine_status_transition_guard
before update of status on public.collected_opportunities
for each row execute function private.collector_quarantine_status_guard();

-- This elevated function is exclusively callable with an authorized service role.
-- It exists so the app service role can READ case history but cannot forge/write it.
create or replace function public.collector_quarantine_decide(
  p_slug text,
  p_action text,
  p_actor_ref text,
  p_reason_code text,
  p_evidence_url text,
  p_note text
) returns jsonb
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_row public.collected_opportunities%rowtype;
  v_case public.collector_quarantine_cases%rowtype;
  v_cycle public.opportunity_cycle_editorial_state%rowtype;
  v_new_status text;
  v_checked text;
begin
  if p_slug is null or p_slug !~ '^[a-z0-9-]+$' then
    raise exception 'collector:invalid_slug';
  end if;
  if p_action not in ('quarantine','clear') or p_action is null then
    raise exception 'collector:invalid_action';
  end if;
  if p_actor_ref is null or length(btrim(p_actor_ref)) not between 5 and 120 then
    raise exception 'collector:editor_required';
  end if;
  if p_evidence_url is null or p_evidence_url !~ '^https://' or length(p_evidence_url) > 2048 then
    raise exception 'collector:official_evidence_required';
  end if;
  if p_note is null or length(btrim(p_note)) < 20 or length(p_note) > 4000 then
    raise exception 'collector:reason_required';
  end if;

  select * into v_row from public.collected_opportunities where slug = p_slug for update;
  if not found then raise exception 'collector:missing_listing'; end if;
  select * into v_case from public.collector_quarantine_cases where slug = p_slug for update;

  if p_action = 'quarantine' then
    if v_row.status = 'quarantined' and v_case.state = 'open' then
      return pg_catalog.jsonb_build_object('slug',p_slug,'state','open','replayed',true);
    end if;
    if v_row.status <> 'live' then raise exception 'collector:not_live'; end if;
    if p_reason_code not in ('source_cycle_mismatch','deadline_mismatch','source_unavailable','misleading_claim','other_editorial') or p_reason_code is null then
      raise exception 'collector:invalid_reason_code';
    end if;

    insert into public.collector_quarantine_cases
      (slug,state,reason_code,opened_by,opened_evidence_url,opened_note)
    values (p_slug,'open',p_reason_code,p_actor_ref,p_evidence_url,p_note)
    on conflict (slug) do update set
      state='open',reason_code=excluded.reason_code,opened_by=excluded.opened_by,
      opened_at=now(),opened_evidence_url=excluded.opened_evidence_url,
      opened_note=excluded.opened_note,cleared_by=null,cleared_at=null,
      cleared_evidence_url=null,cleared_note=null,updated_at=now();

    update public.collected_opportunities set status='quarantined', updated_at=now()
    where slug=p_slug;

    insert into public.collector_quarantine_events
      (slug,action,actor_ref,reason_code,note,evidence_url,status_before,status_after,record_hash)
    values (p_slug,'quarantined',p_actor_ref,p_reason_code,p_note,p_evidence_url,
      v_row.status,'quarantined',md5(v_row.record::text));

    return pg_catalog.jsonb_build_object('slug',p_slug,'state','open','replayed',false);
  end if;

  if v_row.status <> 'quarantined' or v_case.state is distinct from 'open' then
    raise exception 'collector:not_quarantined';
  end if;
  if p_actor_ref = v_case.opened_by then
    raise exception 'collector:separate_reviewer_required';
  end if;
  -- Never clear based on an HTTP 200, a timestamp or a convincing citation.
  -- M3 strict verification requires independent review of nine material facts.
  if v_row.domain_cycle_id is null then
    raise exception 'collector:canonical_cycle_required';
  end if;
  select * into v_cycle from public.opportunity_cycle_editorial_state
    where cycle_id = v_row.domain_cycle_id;
  if v_cycle.strict_verified is distinct from true
      or v_cycle.editorial_state not in ('verified','published','monitored')
      or v_cycle.verified_at is null
      or v_cycle.verified_at <= v_case.opened_at then
    raise exception 'collector:fresh_strict_verification_required';
  end if;

  v_checked := v_row.record #>> '{verification,officialSource,checkedAt}';
  if v_row.record #>> '{verification,officialSource,status}' is distinct from 'confirmed'
    or v_row.record #>> '{verification,deadline,status}' is distinct from 'confirmed'
    or v_checked is null
    or v_checked !~ '^\d{4}-\d{2}-\d{2}$'
    or v_checked::date < current_date - 21
    or v_checked::date > current_date then
    raise exception 'collector:record_fact_confirmation_required';
  end if;

  v_new_status := case when v_row.deadline is null or v_row.deadline < current_date
    then 'expired' else 'live' end;

  update public.collector_quarantine_cases set state='cleared', cleared_by=p_actor_ref,
    cleared_at=now(), cleared_evidence_url=p_evidence_url,
    cleared_note=p_note, updated_at=now() where slug=p_slug;

  update public.collected_opportunities set status=v_new_status, updated_at=now()
    where slug=p_slug;

  insert into public.collector_quarantine_events
    (slug,action,actor_ref,reason_code,note,evidence_url,status_before,status_after,record_hash)
  values (p_slug,'cleared',p_actor_ref,v_case.reason_code,p_note,p_evidence_url,
    v_row.status,v_new_status,md5(v_row.record::text));

  return pg_catalog.jsonb_build_object('slug',p_slug,'state','cleared',
    'status',v_new_status,'replayed',false);
end;
$$;

revoke all on function public.collector_quarantine_decide(text,text,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.collector_quarantine_decide(text,text,text,text,text,text)
  to service_role;

-- Initial two source-confirmed discrepancies, applied only when this migration
-- is explicitly authorized in a later release. Match original URL to avoid
-- accidentally quarantining a record that editorial already corrected.
do $$
begin
  if exists (
    select 1 from public.collected_opportunities
    where slug='2026-nnpcsnepco-national-university-scholarship-award'
      and status='live'
      and record->>'officialUrl'='https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25'
  ) then
    perform public.collector_quarantine_decide(
      '2026-nnpcsnepco-national-university-scholarship-award',
      'quarantine','editorial-source-review-20261120','source_cycle_mismatch',
      'https://candidate.scholastica.ng/schemes/NNPCLTDSNEPCo25',
      '2026-labelled opportunity points to the closed 2025 provider campaign; manual official cycle review required.'
    );
  end if;
  if exists (
    select 1 from public.collected_opportunities
    where slug='100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle'
      and status='live'
      and record->>'officialUrl'='https://www.100ximpact.org/how-to-apply'
      and record->>'deadline'='2026-11-30'
  ) then
    perform public.collector_quarantine_decide(
      '100x-impact-150000-funding-opportunity-for-high-impact-ventures-2026-2027-cycle',
      'quarantine','editorial-source-review-20261120','deadline_mismatch',
      'https://www.100ximpact.org/what-we-offer',
      'Source timetable for the 2026/27 cohort closed in November 2025; collector snapshot advertises 30 November 2026.'
    );
  end if;
end;
$$;
