-- 0116_growth_os: operating tables for the growth control plane. All service-role only (RLS on, no client grants).
-- Rollback: drop the tables below in reverse order; alter table public.signup_attribution drop column signup_country_signal.

alter table public.signup_attribution add column if not exists signup_country_signal text
  check (signup_country_signal is null or signup_country_signal ~ '^[A-Z]{2}$');
comment on column public.signup_attribution.signup_country_signal is 'Approximate country from the request edge at claim time. A signal, NOT the declared country in profiles.country.';

create table if not exists public.job_runs (
  id bigint generated always as identity primary key,
  job text not null,
  trigger text not null default 'schedule' check (trigger in ('schedule', 'manual', 'commissioning')),
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'skipped')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  processed int not null default 0, created int not null default 0, skipped int not null default 0, errors int not null default 0,
  summary text check (summary is null or length(summary) <= 1000),
  detail jsonb not null default '{}'::jsonb
);
create index if not exists job_runs_job_started on public.job_runs (job, started_at desc);

create table if not exists public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (length(kind) <= 60),
  title text not null check (length(title) <= 240),
  why text check (why is null or length(why) <= 1000),
  severity text not null default 'normal' check (severity in ('low', 'normal', 'high')),
  deep_link text check (deep_link is null or deep_link ~ '^/admin'),
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text unique,
  status text not null default 'open' check (status in ('open', 'snoozed', 'done', 'dismissed')),
  snooze_until timestamptz,
  created_at timestamptz not null default now(),
  resolved_at timestamptz, resolved_by text, resolution text check (resolution is null or length(resolution) <= 500)
);
create index if not exists admin_actions_open on public.admin_actions (status, severity, created_at desc);

create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor text not null,
  action text not null check (length(action) <= 80),
  target_type text, target_id text,
  detail jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_at on public.admin_audit (at desc);

create table if not exists public.growth_prospects (
  id uuid primary key default gen_random_uuid(),
  prospect_type text not null check (prospect_type in ('university', 'campus_organization', 'student_organization', 'faculty', 'admissions', 'careers_office', 'international_office', 'financial_aid_office', 'ngo', 'foundation', 'scholarship_provider', 'creator', 'company', 'institutional_buyer', 'community', 'ambassador_prospect')),
  name text not null check (length(name) <= 200),
  organization text, country text check (country is null or country ~ '^[A-Z]{2}$'), institution text, role text,
  source_urls text[] not null default '{}',
  audience text, evidence text, confidence numeric(3, 2) not null default 0 check (confidence between 0 and 1),
  why_fit text, proposed_offer text, acquisition_potential text, commercial_potential text, missing_research text, next_action text,
  contact_route text, contact_source text, contact_public text,
  stage text not null default 'discovered' check (stage in ('discovered', 'researching', 'ready_for_review', 'approved_to_contact', 'sent', 'engaged', 'replied', 'qualified', 'meeting_or_discussion', 'partner', 'won', 'lost', 'snoozed', 'suppressed')),
  owner text, snooze_until timestamptz, suppressed boolean not null default false,
  draft_subject text, draft_body text,
  mission text, run_id bigint references public.job_runs (id) on delete set null,
  dedupe_key text not null unique,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), last_researched_at timestamptz
);
create index if not exists growth_prospects_stage on public.growth_prospects (stage, updated_at desc);

create table if not exists public.growth_prospect_events (
  id bigint generated always as identity primary key,
  prospect_id uuid not null references public.growth_prospects (id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  kind text not null check (kind in ('note', 'stage', 'draft', 'send', 'reply', 'research', 'snooze', 'suppress')),
  body text check (body is null or length(body) <= 4000),
  detail jsonb not null default '{}'::jsonb
);
create index if not exists growth_prospect_events_p on public.growth_prospect_events (prospect_id, at desc);

create table if not exists public.viral_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('opportunity_passport')),
  slug text not null unique check (slug ~ '^[a-z0-9]{10,24}$'),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index if not exists viral_assets_user on public.viral_assets (user_id, created_at desc);

create table if not exists public.viral_events (
  id bigint generated always as identity primary key,
  asset_id uuid not null references public.viral_assets (id) on delete cascade,
  event text not null check (event in ('created', 'shared', 'viewed', 'cta_clicked')),
  at timestamptz not null default now()
);
create index if not exists viral_events_asset on public.viral_events (asset_id, event);

create table if not exists public.plus_surface_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  surface text not null check (surface ~ '^[a-z0-9_]{2,40}$'),
  event text not null check (event in ('upgrade_impression', 'upgrade_clicked', 'checkout_started', 'checkout_completed', 'payment_verified')),
  user_id uuid references auth.users (id) on delete set null,
  context text check (context is null or length(context) <= 80),
  variant text check (variant is null or length(variant) <= 40)
);
create index if not exists plus_surface_events_s on public.plus_surface_events (surface, event, at desc);

create table if not exists public.sponsor_orgs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) <= 200), country text check (country is null or country ~ '^[A-Z]{2}$'), kind text,
  prospect_id uuid references public.growth_prospects (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.sponsor_deals (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.sponsor_orgs (id) on delete cascade,
  seats int not null check (seats > 0 and seats <= 100000),
  starts_at timestamptz not null default now(), expires_at timestamptz not null,
  payment_reference text, amount_minor bigint check (amount_minor is null or amount_minor >= 0), currency text,
  status text not null default 'draft' check (status in ('draft', 'active', 'expired', 'cancelled')),
  created_at timestamptz not null default now(),
  check (expires_at > starts_at)
);
create table if not exists public.sponsor_seats (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.sponsor_deals (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  status text not null default 'open' check (status in ('open', 'assigned', 'active', 'revoked', 'expired')),
  assigned_at timestamptz, activated_at timestamptz,
  unique (deal_id, user_id)
);
create index if not exists sponsor_seats_user on public.sponsor_seats (user_id) where user_id is not null;

create table if not exists public.creators (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) <= 200), platform text, profile_url text check (profile_url is null or profile_url ~ '^https?://'),
  country text check (country is null or country ~ '^[A-Z]{2}$'), audience_size int check (audience_size is null or audience_size >= 0), audience_evidence text,
  status text not null default 'prospect' check (status in ('prospect', 'invited', 'active', 'paused', 'rejected')),
  user_id uuid references auth.users (id) on delete set null,
  code text unique check (code is null or code ~ '^[a-z0-9]{4,24}$'),
  commission_bps int not null default 0 check (commission_bps between 0 and 5000),
  prospect_id uuid references public.growth_prospects (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.commission_ledger (
  id bigint generated always as identity primary key,
  partner_kind text not null check (partner_kind in ('ambassador', 'creator', 'partner')),
  partner_id text not null,
  payment_reference text not null,
  base_minor bigint not null check (base_minor >= 0), currency text not null,
  rate_bps int not null check (rate_bps between 0 and 5000),
  amount_minor bigint not null check (amount_minor >= 0),
  state text not null default 'held' check (state in ('held', 'approved', 'paid', 'reversed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (partner_kind, partner_id, payment_reference)
);

do $$
declare t text;
begin
  foreach t in array array['job_runs', 'admin_actions', 'admin_audit', 'growth_prospects', 'growth_prospect_events', 'viral_assets', 'viral_events', 'plus_surface_events', 'sponsor_orgs', 'sponsor_deals', 'sponsor_seats', 'creators', 'commission_ledger'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
