\set ON_ERROR_STOP on

-- Minimal mirror of the live M2 production schema that M3 depends on.
-- This fixture is intentionally local-only and contains no production data.

create schema if not exists private;
create schema if not exists extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;
  END IF;
END
$$;

create extension if not exists pgcrypto with schema extensions;

grant usage on schema public to anon, authenticated, service_role;

create table public.opportunity_providers (
  id text primary key,
  slug text not null unique,
  name text not null,
  website_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_providers_id_shape check (id like 'provider:%'),
  constraint opportunity_providers_slug_shape check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$')
);

create table public.opportunity_programmes (
  id text primary key,
  provider_id text not null references public.opportunity_providers(id) on update cascade on delete restrict,
  slug text not null,
  name text not null,
  kind text not null default 'other',
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_programmes_id_shape check (id like 'programme:%'),
  constraint opportunity_programmes_slug_shape check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint opportunity_programmes_kind check (kind = any (array[
    'scholarship','bursary','fellowship','grant','award','competition','internship',
    'graduate_programme','traineeship','accelerator','research_opportunity','exchange',
    'training','conference','other'
  ])),
  constraint opportunity_programmes_status check (status = any (array['active','inactive','archived'])),
  unique (provider_id, slug)
);

create table public.opportunity_cycles (
  id text primary key,
  programme_id text not null references public.opportunity_programmes(id) on update cascade on delete restrict,
  cycle_key text not null,
  legacy_slug text not null unique,
  title text not null,
  status text not null default 'live',
  opens_on date,
  deadline date,
  host_country text,
  levels text[] not null default '{}',
  fields text[] not null default '{}',
  destinations text[] not null default '{}',
  funding jsonb not null default '{}'::jsonb,
  eligibility jsonb not null default '{}'::jsonb,
  requirements jsonb not null default '[]'::jsonb,
  official_url text,
  application_url text,
  source_url text,
  verification_state text not null default 'unverified',
  change_state text not null default 'unknown',
  source_origin text not null default 'collector',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint opportunity_cycles_id_shape check (id like 'cycle:%'),
  constraint opportunity_cycles_status check (status = any (array['live','closed','expired','rejected','archived','withdrawn'])),
  constraint opportunity_cycles_verification_state check (verification_state = any (array[
    'unverified','source_confirmed','verified','needs_review','source_unavailable','invalid','scam'
  ])),
  constraint opportunity_cycles_change_state check (change_state = any (array['unknown','unchanged','changed','review_required'])),
  constraint opportunity_cycles_origin check (source_origin = any (array['collector','editorial','migration'])),
  unique (programme_id, cycle_key)
);

create index opportunity_programmes_provider_idx on public.opportunity_programmes(provider_id);
create index opportunity_cycles_programme_idx on public.opportunity_cycles(programme_id);
create index opportunity_cycles_deadline_idx on public.opportunity_cycles(deadline) where deadline is not null;
create index opportunity_cycles_status_deadline_idx on public.opportunity_cycles(status, deadline);

alter table public.opportunity_providers enable row level security;
alter table public.opportunity_programmes enable row level security;
alter table public.opportunity_cycles enable row level security;

revoke all on public.opportunity_providers from public, anon, authenticated;
revoke all on public.opportunity_programmes from public, anon, authenticated;
revoke all on public.opportunity_cycles from public, anon, authenticated;
grant select, insert, update, delete on public.opportunity_providers to service_role;
grant select, insert, update, delete on public.opportunity_programmes to service_role;
grant select, insert, update, delete on public.opportunity_cycles to service_role;

insert into public.opportunity_providers(id, slug, name)
values ('provider:provider-one', 'provider-one', 'Provider One');

insert into public.opportunity_programmes(id, provider_id, slug, name, kind, status)
values (
  'programme:provider-one:programme-one',
  'provider:provider-one',
  'programme-one',
  'Programme One',
  'scholarship',
  'active'
);

insert into public.opportunity_cycles(
  id, programme_id, cycle_key, legacy_slug, title, status, deadline, host_country,
  levels, fields, destinations, funding, eligibility, requirements, official_url,
  verification_state, change_state, source_origin
) values
(
  'cycle:programme-one-2027',
  'programme:provider-one:programme-one',
  '2027',
  'programme-one-2027',
  'Programme One 2027',
  'live',
  date '2027-12-31',
  'NG',
  array['undergraduate'],
  array['biotechnology'],
  array['NG'],
  '{"type":"full"}'::jsonb,
  '{"countries":["NG"]}'::jsonb,
  '["passport"]'::jsonb,
  'https://example.org/programme-one',
  'source_confirmed',
  'unknown',
  'collector'
),
(
  'cycle:programme-one-2028',
  'programme:provider-one:programme-one',
  '2028',
  'programme-one-2028',
  'Programme One 2028',
  'live',
  date '2028-12-31',
  'NG',
  array['undergraduate'],
  array['biotechnology'],
  array['NG'],
  '{"type":"full"}'::jsonb,
  '{"countries":["NG"]}'::jsonb,
  '["passport"]'::jsonb,
  'https://example.org/programme-one',
  'unverified',
  'unknown',
  'collector'
);
