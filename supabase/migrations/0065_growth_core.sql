-- M18 Growth Runtime core: runs, sources, signals, market cells, demand objects, observations, decisions, audit, idempotency.
--
-- Safety boundary: every growth_* table is reachable only through the service role or through the growth_api_* function set
-- (0069). Those functions are SECURITY DEFINER and owned by the dedicated role growth_owner, which has grants on growth_*
-- tables ONLY. It has no privilege on authentication, payments, subscriptions, eligibility, learner evidence, certificates,
-- profiles, referrals or opportunity tables, so even a bug in the functions cannot mutate them.
-- Rollback: drop the growth_* tables and growth_* functions, then drop role growth_owner. Nothing outside growth_* is altered
-- except the additive referrals columns in 0067.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'growth_owner') then
    create role growth_owner nologin noinherit;
  end if;
end $$;
grant usage on schema public to growth_owner;
-- The migrating role must be able to hand function ownership to growth_owner (needed for SECURITY DEFINER ownership in 0068/0069).
do $$ begin
  begin execute format('grant growth_owner to %I', current_user); exception when others then null; end;
end $$;

-- ───────────────────────── sources of signals ─────────────────────────
create table public.growth_sources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  kind text not null check (kind in ('internal', 'external')),
  name text not null,
  status text not null default 'connected' check (status in ('connected', 'adapter_defined', 'disabled')),
  note text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Honest registry: 'adapter_defined' means the interface exists but no real, permitted data source is connected.
insert into public.growth_sources (slug, kind, name, status, note) values
  ('internal.analytics', 'internal', 'First-party analytics events (cookieless, daily visitor hash)', 'connected', 'analytics_events; aggregate only, k >= 5'),
  ('internal.user_state', 'internal', 'Aggregates of synced user state (saves, applications, reminders)', 'connected', 'k >= 5 distinct users per cell; no per-user output'),
  ('internal.referrals', 'internal', 'Referral funnel counts', 'connected', 'aggregate counts per day and channel; no identities'),
  ('internal.learning', 'internal', 'Learning and career activity aggregates', 'connected', 'feature-detected: learner_evidence; other tables when they exist'),
  ('internal.search_terms', 'internal', 'Normalised on-site search terms with result bucket', 'connected', 'requires the producer change in docs/integration/growth.md before any data exists'),
  ('internal.content', 'internal', 'Content and distribution performance recorded by the operator', 'connected', 'growth_distribution_results'),
  ('external.sitemap', 'external', 'Own public sitemap (indexable URL inventory)', 'connected', 'public data, no secret'),
  ('external.search_console', 'external', 'Search demand and indexing (Search Console)', 'adapter_defined', 'source not connected: needs OAuth credentials we do not have'),
  ('external.bing_webmaster', 'external', 'Search demand and indexing (Bing Webmaster)', 'adapter_defined', 'source not connected: needs an API key we do not have'),
  ('external.provider_changes', 'external', 'Provider and programme changes', 'adapter_defined', 'source not connected: owned by the opportunity engine (M3); no feed wired here'),
  ('external.distribution_performance', 'external', 'Per-channel distribution analytics', 'adapter_defined', 'source not connected: channel credentials not held by this repo'),
  ('external.partner_responses', 'external', 'Partner replies', 'adapter_defined', 'source not connected: recorded manually through record_outreach');

-- ───────────────────────── runs (resumable) ─────────────────────────
create table public.growth_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique check (run_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  kind text not null check (kind in ('daily', 'weekly', 'adhoc')),
  status text not null default 'running' check (status in ('running', 'paused', 'completed', 'failed', 'abandoned')),
  plan jsonb not null default '[]'::jsonb check (jsonb_typeof(plan) = 'array'),
  steps_done text[] not null default '{}',
  cursor jsonb not null default '{}'::jsonb check (jsonb_typeof(cursor) = 'object'),
  operator_label text,
  error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index growth_runs_status_started on public.growth_runs (status, started_at desc);

-- ───────────────────────── market cells ─────────────────────────
create table public.growth_market_cells (
  id uuid primary key default gen_random_uuid(),
  cell_key text not null unique,
  country text,
  destination text,
  field text,
  audience text,
  created_at timestamptz not null default now(),
  check (coalesce(country, destination, field, audience) is not null)
);

-- ───────────────────────── signals ─────────────────────────
create table public.growth_signals (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.growth_sources (id),
  signal_key text not null check (length(signal_key) between 1 and 300),
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{0,59}$'),
  occurred_on date not null,
  window_days int not null default 1 check (window_days between 1 and 400),
  market_cell_id uuid references public.growth_market_cells (id),
  dims jsonb not null default '{}'::jsonb check (jsonb_typeof(dims) = 'object'),
  value numeric not null,
  distinct_users int check (distinct_users is null or distinct_users >= 0),
  user_derived boolean not null default false,
  run_id uuid references public.growth_runs (id),
  created_at timestamptz not null default now(),
  unique (source_id, signal_key),
  -- k-anonymity backstop: a user-derived cell can never be stored with fewer than 5 distinct users.
  check (not user_derived or distinct_users >= 5)
);
create index growth_signals_kind_day on public.growth_signals (kind, occurred_on desc);
create index growth_signals_cell on public.growth_signals (market_cell_id) where market_cell_id is not null;
create index growth_signals_run on public.growth_signals (run_id) where run_id is not null;

-- ───────────────────────── demand objects and observations ─────────────────────────
create table public.growth_demand_objects (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique check (length(dedupe_key) between 1 and 400),
  intent text not null check (length(intent) between 1 and 200),
  audience text not null default 'unknown',
  geography text not null default 'unknown',
  lifecycle_stage text not null default 'unknown'
    check (lifecycle_stage in ('discover', 'evaluate', 'prepare', 'apply', 'decide', 'arrive', 'grow', 'unknown')),
  related_entity_type text not null default 'none'
    check (related_entity_type in ('none', 'opportunity', 'provider', 'programme', 'skill', 'course', 'country', 'field')),
  related_entity_id text,
  market_cell_id uuid references public.growth_market_cells (id),
  status text not null default 'active' check (status in ('active', 'dormant', 'retired')),
  priority_score numeric check (priority_score is null or priority_score >= 0),
  score_breakdown jsonb check (score_breakdown is null or jsonb_typeof(score_breakdown) = 'object'),
  scored_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_observed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((related_entity_type = 'none') = (related_entity_id is null))
);
create index growth_demand_objects_priority on public.growth_demand_objects (priority_score desc nulls last) where status = 'active';
create index growth_demand_objects_cell on public.growth_demand_objects (market_cell_id) where market_cell_id is not null;

create table public.growth_demand_observations (
  id uuid primary key default gen_random_uuid(),
  demand_object_id uuid not null references public.growth_demand_objects (id),
  signal_id uuid references public.growth_signals (id),
  obs_key text not null check (length(obs_key) between 1 and 300),
  metric text not null check (metric in ('searches', 'zero_results', 'views', 'saves', 'applications', 'conversions', 'referrals', 'content_gap', 'external_mention', 'other')),
  value numeric not null check (value >= 0),
  distinct_users int check (distinct_users is null or distinct_users >= 5),
  observed_on date not null,
  source_id uuid not null references public.growth_sources (id),
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  created_at timestamptz not null default now(),
  unique (demand_object_id, obs_key)
);
create index growth_demand_observations_signal on public.growth_demand_observations (signal_id) where signal_id is not null;
create index growth_demand_observations_source on public.growth_demand_observations (source_id);
create index growth_demand_observations_day on public.growth_demand_observations (demand_object_id, observed_on desc);

-- ───────────────────────── decisions (append-only) and the evidence behind each ─────────────────────────
create table public.growth_decisions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.growth_runs (id),
  kind text not null check (kind in ('create_content', 'update_content', 'distribute', 'pause', 'experiment', 'outreach', 'hold', 'no_action', 'other')),
  subject_type text not null check (subject_type in ('demand_object', 'content_asset', 'content_version', 'channel', 'partner', 'experiment', 'market_cell', 'other')),
  subject_id text,
  summary text not null check (length(summary) between 1 and 500),
  rationale text not null check (length(rationale) between 1 and 4000),
  outcome jsonb not null default '{}'::jsonb check (jsonb_typeof(outcome) = 'object'),
  -- A decision with no supporting signal must say so; only hold / no_action may do that.
  no_evidence_reason text,
  decided_by text not null default 'operator',
  decided_at timestamptz not null default now()
);
create index growth_decisions_run on public.growth_decisions (run_id) where run_id is not null;
create index growth_decisions_at on public.growth_decisions (decided_at desc);

create table public.growth_decision_evidence (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.growth_decisions (id),
  observation_id uuid references public.growth_demand_observations (id),
  signal_id uuid references public.growth_signals (id),
  note text,
  created_at timestamptz not null default now(),
  check (observation_id is not null or signal_id is not null)
);
create index growth_decision_evidence_decision on public.growth_decision_evidence (decision_id);
create index growth_decision_evidence_obs on public.growth_decision_evidence (observation_id) where observation_id is not null;
create index growth_decision_evidence_sig on public.growth_decision_evidence (signal_id) where signal_id is not null;
create unique index growth_decision_evidence_unique on public.growth_decision_evidence
  (decision_id, coalesce(observation_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(signal_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ───────────────────────── idempotency and audit ─────────────────────────
create table public.growth_idempotency (
  verb text not null,
  idem_key text not null check (length(idem_key) between 8 and 128),
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (verb, idem_key)
);

create table public.growth_audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  verb text not null,
  idem_key text,
  outcome text not null check (outcome in ('ok', 'replayed', 'rejected', 'error', 'rate_limited')),
  http_status int,
  request_hash text,
  detail jsonb not null default '{}'::jsonb
);
create index growth_audit_log_at on public.growth_audit_log (at desc);

-- Append-only: decisions, their evidence and the audit log can never be updated or deleted.
create or replace function public.growth_forbid_mutation() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'raise_exception';
end $$;
create trigger growth_decisions_append_only before update or delete on public.growth_decisions
  for each row execute function public.growth_forbid_mutation();
create trigger growth_decision_evidence_append_only before update or delete on public.growth_decision_evidence
  for each row execute function public.growth_forbid_mutation();
create trigger growth_audit_log_append_only before update or delete on public.growth_audit_log
  for each row execute function public.growth_forbid_mutation();

-- ───────────────────────── RLS and grants ─────────────────────────
-- RLS on, no anon/authenticated policy. Only growth_owner (the owner of the growth_api_* functions) gets a policy;
-- service_role bypasses RLS. Later growth migrations repeat this block for their own tables.
do $$
declare t text;
begin
  for t in select unnest(array['growth_sources','growth_runs','growth_market_cells','growth_signals','growth_demand_objects',
    'growth_demand_observations','growth_decisions','growth_decision_evidence','growth_idempotency','growth_audit_log']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    if t in ('growth_decisions', 'growth_decision_evidence', 'growth_audit_log') then
      execute format('grant select, insert on table public.%I to growth_owner', t);
    else
      execute format('grant select, insert, update on table public.%I to growth_owner', t);
    end if;
  end loop;
end $$;
