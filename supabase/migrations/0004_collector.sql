-- Automatic opportunity collector (Vercel cron + Groq). Only the server (secret key) writes here.
-- collected_posts: every post seen on an opportunity site or search, and what happened to it.
create table if not exists public.collected_posts (
  url text primary key,
  source text not null,
  title text not null default '',
  published_at timestamptz,
  status text not null default 'queued' check (status in ('queued','added','rejected','duplicate','error')),
  reason text,
  slug text,
  tries int not null default 0,
  first_seen timestamptz not null default now(),
  processed_at timestamptz
);
create index if not exists collected_posts_queue on public.collected_posts (status, published_at desc nulls last);
alter table public.collected_posts enable row level security;

-- collected_opportunities: records in the same shape as content/opportunities/*.json. Public can read live ones
-- (the build merges them in); nobody but the server can write.
create table if not exists public.collected_opportunities (
  slug text primary key,
  status text not null default 'live' check (status in ('live','expired','rejected')),
  record jsonb not null,
  official_key text not null,
  title_key text not null,
  deadline date,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists collected_opportunities_official on public.collected_opportunities (official_key);
alter table public.collected_opportunities enable row level security;
create policy "anyone reads live collected listings" on public.collected_opportunities for select using (status = 'live');

-- One row: when listings last changed and when the site was last rebuilt for them.
create table if not exists public.collector_state (
  id int primary key default 1 check (id = 1),
  changed_at timestamptz,
  deployed_at timestamptz
);
insert into public.collector_state (id) values (1) on conflict do nothing;
alter table public.collector_state enable row level security;
