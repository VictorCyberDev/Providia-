-- M3 — Providia Editorial, Provenance & Change Intelligence
-- Additive, server-only provenance foundation. This migration is NOT authorized for production
-- until the M3 branch passes independent review and explicit closure approval.

create table if not exists public.opportunity_sources (
  id bigint generated always as identity primary key,
  provider_id text references public.opportunity_providers(id) on update cascade on delete restrict,
  programme_id text references public.opportunity_programmes(id) on update cascade on delete restrict,
  cycle_id text references public.opportunity_cycles(id) on update cascade on delete restrict,
  url text not null,
  normalized_url text not null,
  source_type text not null,
  tier smallint not null,
  is_official boolean not null default false,
  status text not null default 'active',
  first_seen_at timestamptz not null default now(),
  last_checked_at timestamptz,
  last_available_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_sources_type check (source_type = any (array[
    'official_owner','official_application','official_announcement','reputable_secondary','community_discovery'
  ])),
  constraint opportunity_sources_tier check (tier between 1 and 4),
  constraint opportunity_sources_status check (status = any (array['active','unavailable','redirected','retired'])),
  constraint opportunity_sources_scope check (provider_id is not null or programme_id is not null or cycle_id is not null),
  constraint opportunity_sources_tier_consistency check (
    (source_type in ('official_owner','official_application') and tier = 1 and is_official) or
    (source_type = 'official_announcement' and tier = 2 and is_official) or
    (source_type = 'reputable_secondary' and tier = 3 and not is_official) or
    (source_type = 'community_discovery' and tier = 4 and not is_official)
  ),
  unique (normalized_url, provider_id, programme_id, cycle_id)
);

create table if not exists public.opportunity_source_snapshots (
  id bigint generated always as identity primary key,
  source_id bigint not null references public.opportunity_sources(id) on update cascade on delete restrict,
  content_hash text not null,
  structured_hash text,
  fetched_at timestamptz not null,
  http_status integer,
  available boolean not null default true,
  extractor_version text,
  structured_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint opportunity_source_snapshots_hash check (content_hash ~ '^[a-f0-9]{64}$'),
  constraint opportunity_source_snapshots_structured_hash check (structured_hash is null or structured_hash ~ '^[a-f0-9]{64}$')
);

-- A snapshot row is an immutable observation, not merely a unique content blob. The same source may
-- legitimately produce the same content hash on multiple fetches; those repeated observations are
-- required to prove that evidence was re-checked after a later material change.
create index if not exists opportunity_source_snapshots_source_hash_idx
  on public.opportunity_source_snapshots(source_id, content_hash);

create table if not exists public.opportunity_cycle_editorial_state (
  cycle_id text primary key references public.opportunity_cycles(id) on update cascade on delete restrict,
  editorial_state text not null default 'discovered',
  strict_verified boolean not null default false,
  evidence_density numeric(5,4) not null default 0,
  verified_at timestamptz,
  last_reviewed_at timestamptz,
  last_material_change_at timestamptz,
  reverify_reason text,
  updated_at timestamptz not null default now(),
  constraint opportunity_cycle_editorial_state_value check (editorial_state = any (array[
    'discovered','source_captured','structured','editorial_review','verified','published','monitored',
    'reverify_required','closed','archived','withdrawn','invalid','scam','source_unavailable'
  ])),
  constraint opportunity_cycle_editorial_density check (evidence_density between 0 and 1),
  constraint opportunity_cycle_editorial_verified_consistency check (
    not strict_verified or (editorial_state in ('verified','published','monitored') and verified_at is not null)
  )
);

create table if not exists public.opportunity_editorial_events (
  id bigint generated always as identity primary key,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  from_state text,
  to_state text not null,
  event_type text not null,
  actor_type text not null,
  actor_ref text,
  reason text,
  evidence_refs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint opportunity_editorial_events_actor check (actor_type = any (array['system','collector','editorial','migration'])),
  constraint opportunity_editorial_events_type check (event_type = any (array[
    'transition','review','verification','publication','monitoring','correction','reverification','closure','archive'
  ]))
);

create table if not exists public.opportunity_fact_evidence (
  id bigint generated always as identity primary key,
  cycle_id text not null references public.opportunity_cycles(id) on update cascade on delete restrict,
  fact_key text not null,
  fact_value jsonb,
  fact_hash text not null,
  source_id bigint not null references public.opportunity_sources(id) on update cascade on delete restrict,
  snapshot_id bigint references public.opportunity_source_snapshots(id) on update cascade on delete restrict,
  evidence_status text not null default 'supported',
  review_state text not null default 'unreviewed',
  verified_at timestamptz,
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  correction_of_id bigint references public.opportunity_fact_evidence(id) on update cascade on delete restrict,
  editorial_event_id bigint references public.opportunity_editorial_events(id) on update cascade on delete restrict,
  created_at timestamptz not null default now(),
  constraint opportunity_fact_evidence_key check (fact_key = any (array[
    'status','opens_on','deadline','funding','eligibility','requirements','language_requirements','application_url','official_url',
    'provider','programme_kind','host_country','levels','fields','destinations'
  ])),
  constraint opportunity_fact_evidence_hash check (fact_hash ~ '^[a-f0-9]{64}$'),
  constraint opportunity_fact_evidence_status check (evidence_status = any (array[
    'supported','conflicting','superseded','withdrawn','unresolved'
  ])),
  constraint opportunity_fact_evidence_review check (review_state = any (array[
    'unreviewed','reviewed','verified','reverify_required','rejected'
  ])),
  constraint opportunity_fact_evidence_verified check (review_state <> 'verified' or verified_at is not null)
);

create index if not exists opportunity_sources_cycle_idx on public.opportunity_sources(cycle_id);
create index if not exists opportunity_sources_programme_idx on public.opportunity_sources(programme_id);
create index if not exists opportunity_source_snapshots_source_fetched_idx on public.opportunity_source_snapshots(source_id, fetched_at desc);
create index if not exists opportunity_fact_evidence_cycle_fact_idx on public.opportunity_fact_evidence(cycle_id, fact_key, created_at desc);
create index if not exists opportunity_editorial_events_cycle_created_idx on public.opportunity_editorial_events(cycle_id, created_at desc);

alter table public.opportunity_sources enable row level security;
alter table public.opportunity_source_snapshots enable row level security;
alter table public.opportunity_cycle_editorial_state enable row level security;
alter table public.opportunity_editorial_events enable row level security;
alter table public.opportunity_fact_evidence enable row level security;

revoke all on public.opportunity_sources from public, anon, authenticated;
revoke all on public.opportunity_source_snapshots from public, anon, authenticated;
revoke all on public.opportunity_cycle_editorial_state from public, anon, authenticated;
revoke all on public.opportunity_editorial_events from public, anon, authenticated;
revoke all on public.opportunity_fact_evidence from public, anon, authenticated;

-- Source metadata and the mutable cycle projection may be updated by trusted server processes.
grant select, insert, update on public.opportunity_sources to service_role;
grant select, insert on public.opportunity_source_snapshots to service_role;
grant select, insert, update on public.opportunity_cycle_editorial_state to service_role;
-- Evidence and editorial history are append-only. Corrections append a new row/event.
grant select, insert on public.opportunity_editorial_events to service_role;
grant select, insert on public.opportunity_fact_evidence to service_role;

grant usage, select on sequence public.opportunity_sources_id_seq to service_role;
grant usage, select on sequence public.opportunity_source_snapshots_id_seq to service_role;
grant usage, select on sequence public.opportunity_editorial_events_id_seq to service_role;
grant usage, select on sequence public.opportunity_fact_evidence_id_seq to service_role;

create or replace function private.m3_reject_history_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception 'M3 history is append-only; append a correction or superseding event instead';
end;
$$;

revoke all on function private.m3_reject_history_mutation() from public, anon, authenticated;

create trigger m3_source_snapshots_append_only
before update or delete on public.opportunity_source_snapshots
for each row execute function private.m3_reject_history_mutation();

create trigger m3_editorial_events_append_only
before update or delete on public.opportunity_editorial_events
for each row execute function private.m3_reject_history_mutation();

create trigger m3_fact_evidence_append_only
before update or delete on public.opportunity_fact_evidence
for each row execute function private.m3_reject_history_mutation();
