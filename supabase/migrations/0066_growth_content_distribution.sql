-- M18 Growth Runtime: content assets, versions, sources, internal links, distribution jobs and results.
-- Content here is marketing/editorial output. It never stores or alters verified opportunity facts: a version cites its
-- sources (content_sources) and an unsourced version cannot be approved (enforced in growth_api_approve_content_version).
-- Rollback: drop the six growth_content_* / growth_distribution_* / growth_internal_links tables.

create table public.growth_content_assets (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  kind text not null check (kind in ('guide', 'explainer', 'checklist', 'post', 'newsletter', 'landing', 'tool_page', 'other')),
  title text not null check (length(title) between 1 and 200),
  audience text not null default 'unknown',
  locale text not null default 'en' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  demand_object_id uuid references public.growth_demand_objects (id),
  decision_id uuid references public.growth_decisions (id),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now()
);
create index growth_content_assets_demand on public.growth_content_assets (demand_object_id) where demand_object_id is not null;
create index growth_content_assets_decision on public.growth_content_assets (decision_id) where decision_id is not null;

create table public.growth_content_versions (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.growth_content_assets (id),
  version int not null check (version >= 1),
  status text not null default 'draft' check (status in ('draft', 'review', 'approved', 'published', 'retired')),
  title text not null check (length(title) between 1 and 200),
  summary text,
  body text not null check (length(body) between 1 and 200000),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by text,
  unique (asset_id, version),
  check ((status in ('approved', 'published')) = (approved_at is not null) or status in ('retired'))
);

create table public.growth_content_sources (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.growth_content_versions (id),
  source_type text not null check (source_type in ('opportunity_cycle', 'official_url', 'growth_signal', 'internal_page', 'other')),
  ref text not null check (length(ref) between 1 and 500),
  url text check (url is null or url ~ '^https://'),
  note text,
  created_at timestamptz not null default now(),
  unique (version_id, source_type, ref)
);

create table public.growth_internal_links (
  id uuid primary key default gen_random_uuid(),
  from_asset_id uuid not null references public.growth_content_assets (id),
  to_path text not null check (to_path ~ '^/[A-Za-z0-9/_\-.#?=&%]*$' and length(to_path) <= 300),
  anchor_text text not null check (length(anchor_text) between 1 and 200),
  rel_kind text not null default 'related' check (rel_kind in ('related', 'source', 'next_step', 'tool')),
  created_at timestamptz not null default now(),
  unique (from_asset_id, to_path)
);

create table public.growth_distribution_jobs (
  id uuid primary key default gen_random_uuid(),
  content_version_id uuid not null references public.growth_content_versions (id),
  channel text not null check (channel in ('web', 'x', 'linkedin', 'whatsapp', 'telegram', 'email_newsletter', 'partner', 'other')),
  status text not null default 'queued' check (status in ('queued', 'claimed', 'sent', 'failed', 'cancelled')),
  scheduled_for timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  attempts int not null default 0 check (attempts >= 0),
  decision_id uuid references public.growth_decisions (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (content_version_id, channel, scheduled_for)
);
create index growth_distribution_jobs_queue on public.growth_distribution_jobs (status, scheduled_for);
create index growth_distribution_jobs_decision on public.growth_distribution_jobs (decision_id) where decision_id is not null;

create table public.growth_distribution_results (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.growth_distribution_jobs (id),
  outcome text not null check (outcome in ('sent', 'failed', 'metrics')),
  external_ref text,
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  error text,
  recorded_at timestamptz not null default now()
);
create index growth_distribution_results_job on public.growth_distribution_results (job_id, recorded_at desc);

do $$
declare t text;
begin
  for t in select unnest(array['growth_content_assets','growth_content_versions','growth_content_sources','growth_internal_links',
    'growth_distribution_jobs','growth_distribution_results']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    execute format('grant select, insert, update on table public.%I to growth_owner', t);
  end loop;
end $$;
