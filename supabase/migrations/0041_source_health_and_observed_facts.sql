-- 0041_source_health_and_observed_facts (M12/M27): health, recovery, observed facts and fact-level review flags.
-- Additive. New tables only.
--
--   source_health          one row per source: health state, consecutive failures, LAST-KNOWN-GOOD snapshot pointer
--   source_snapshot_facts  normalized facts read from a snapshot, with a per-fact fingerprint (append-only)
--   source_events          ledger of health and change events: unavailable, restored, redirected, replaced, expired,
--                          material change, no meaningful change (append-only)
--   source_fact_flags      fact-level review flags: ONE fact under review, never the whole cycle
--
-- Observed facts are observations, not evidence: they live here, not in opportunity_fact_evidence, and an editor
-- must record evidence through the M3 gate before anything is verified.
--
-- Rollback (this migration only): drop table public.source_fact_flags, public.source_events,
--   public.source_snapshot_facts, public.source_health;

create table if not exists public.source_health (
  source_id bigint primary key references public.opportunity_sources(id) on update cascade on delete restrict,
  health_state text not null default 'healthy',
  consecutive_failures integer not null default 0,
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_http_status integer,
  last_known_good_snapshot_id bigint references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  last_known_good_at timestamptz,
  stale_since timestamptz,
  redirect_scope text not null default 'none',
  final_url text,
  state_changed_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint source_health_state check (health_state = any (array['healthy','degraded','unavailable','restored','redirected','replaced','expired'])),
  constraint source_health_failures check (consecutive_failures >= 0),
  constraint source_health_scope check (redirect_scope = any (array['none','same_site_temporary','same_site_permanent','cross_site']))
);
create index if not exists source_health_lkg_idx on public.source_health(last_known_good_snapshot_id) where last_known_good_snapshot_id is not null;
create index if not exists source_health_state_idx on public.source_health(health_state) where health_state <> 'healthy';

create table if not exists public.source_snapshot_facts (
  id bigint generated always as identity primary key,
  snapshot_id bigint not null references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  source_id bigint not null references public.opportunity_sources(id) on update cascade on delete restrict,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  fact_key text not null,
  fact_value jsonb not null,
  fingerprint text not null,
  evidence_method text not null,
  snippet text,
  extractor_version text,
  created_at timestamptz not null default now(),
  constraint source_snapshot_facts_key check (fact_key = any (array['status','opens_on','deadline','application_url'])),
  constraint source_snapshot_facts_fingerprint check (fingerprint ~ '^[a-f0-9]{64}$'),
  constraint source_snapshot_facts_method check (evidence_method = any (array['keyword_date','phrase','link'])),
  constraint source_snapshot_facts_snippet check (snippet is null or length(snippet) <= 400),
  unique (snapshot_id, fact_key)
);
create index if not exists source_snapshot_facts_source_idx on public.source_snapshot_facts(source_id, snapshot_id desc);
create index if not exists source_snapshot_facts_cycle_idx on public.source_snapshot_facts(cycle_id, fact_key);

create table if not exists public.source_events (
  id bigint generated always as identity primary key,
  source_id bigint not null references public.opportunity_sources(id) on update cascade on delete restrict,
  cycle_id text references public.opportunity_cycles(id) on update cascade on delete restrict,
  event_type text not null,
  snapshot_id bigint references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint source_events_type check (event_type = any (array[
    'degraded','source_unavailable','source_restored','redirected','replaced','expired','material_change','no_meaningful_change'
  ]))
);
create index if not exists source_events_source_idx on public.source_events(source_id, created_at desc);
create index if not exists source_events_cycle_idx on public.source_events(cycle_id, created_at desc) where cycle_id is not null;
create index if not exists source_events_snapshot_idx on public.source_events(snapshot_id) where snapshot_id is not null;

create table if not exists public.source_fact_flags (
  id bigint generated always as identity primary key,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  fact_key text not null,
  flag_state text not null default 'open',
  reason text not null,
  source_id bigint references public.opportunity_sources(id) on update cascade on delete restrict,
  change_event_id bigint references public.opportunity_change_events(id) on update cascade on delete restrict,
  raised_at timestamptz not null default now(),
  cleared_at timestamptz,
  cleared_by text,
  clear_note text,
  constraint source_fact_flags_key check (fact_key = any (array[
    'status','opens_on','deadline','funding','eligibility','requirements','language_requirements','application_url','official_url',
    'provider','programme_kind','host_country','levels','fields','destinations'
  ])),
  constraint source_fact_flags_state check (flag_state = any (array['open','cleared'])),
  constraint source_fact_flags_clear_audit check (
    (flag_state = 'open' and cleared_at is null and cleared_by is null)
    or (flag_state = 'cleared' and cleared_at is not null and nullif(btrim(cleared_by), '') is not null)
  )
);
create index if not exists source_fact_flags_open_idx on public.source_fact_flags(cycle_id, fact_key) where flag_state = 'open';
create index if not exists source_fact_flags_source_idx on public.source_fact_flags(source_id) where source_id is not null;
create index if not exists source_fact_flags_change_idx on public.source_fact_flags(change_event_id) where change_event_id is not null;

create trigger source_snapshot_facts_append_only
before update or delete on public.source_snapshot_facts
for each row execute function private.source_reject_history_mutation();
create trigger source_events_append_only
before update or delete on public.source_events
for each row execute function private.source_reject_history_mutation();

-- A flag is raised once and can only be cleared (open -> cleared) with an accountable actor. It is never reopened or deleted.
create or replace function private.source_validate_flag_update()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'fact flags are never deleted';
  end if;
  if old.flag_state <> 'open' or new.flag_state <> 'cleared' then
    raise exception 'a fact flag can only be cleared once';
  end if;
  if new.cycle_id is distinct from old.cycle_id or new.fact_key is distinct from old.fact_key or new.reason is distinct from old.reason
     or new.source_id is distinct from old.source_id or new.change_event_id is distinct from old.change_event_id or new.raised_at is distinct from old.raised_at then
    raise exception 'only the clearing columns of a fact flag can change';
  end if;
  return new;
end;
$$;
revoke all on function private.source_validate_flag_update() from public, anon, authenticated;
create trigger source_fact_flags_guard
before update or delete on public.source_fact_flags
for each row execute function private.source_validate_flag_update();

alter table public.source_health enable row level security;
alter table public.source_snapshot_facts enable row level security;
alter table public.source_events enable row level security;
alter table public.source_fact_flags enable row level security;

revoke all on public.source_health, public.source_snapshot_facts, public.source_events, public.source_fact_flags from public, anon, authenticated;
grant select on public.source_health, public.source_snapshot_facts, public.source_events, public.source_fact_flags to service_role;
