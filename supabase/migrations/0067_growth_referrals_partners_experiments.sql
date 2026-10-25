-- M18 Growth Runtime: referral attribution (additive), partners, outreach, hypotheses, experiments, outcomes.
-- referrals (0001/0002) already exists with RLS "see my referrals". It is EXTENDED additively; the growth role gets no grant on it.
-- Aggregate referral funnel counts reach growth through the read-only growth_sense_referrals (0068) and growth_referral_events.
-- Rollback: alter table public.referrals drop column source_channel, drop column campaign; drop the growth_* tables below.

alter table public.referrals add column if not exists source_channel text check (source_channel is null or source_channel ~ '^[a-z0-9_]{1,40}$');
alter table public.referrals add column if not exists campaign text check (campaign is null or campaign ~ '^[a-z0-9_-]{1,60}$');
comment on column public.referrals.source_channel is 'Optional attribution: the channel the invite link was shared on. Written by the referral claim flow, never by growth.';

-- Aggregate, identity-free referral funnel counts per day/channel recorded by the operator or sensing job.
create table public.growth_referral_events (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  kind text not null check (kind in ('link_visit', 'signup', 'confirmed', 'rejected')),
  channel text not null default 'unknown' check (channel ~ '^[a-z0-9_]{1,40}$'),
  campaign text not null default '' check (campaign ~ '^[a-z0-9_-]{0,60}$'),
  event_count int not null check (event_count >= 0),
  distinct_referrers int check (distinct_referrers is null or distinct_referrers >= 5),
  created_at timestamptz not null default now(),
  unique (day, kind, channel, campaign)
);

create table public.growth_partners (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  name text not null check (length(name) between 1 and 200),
  kind text not null check (kind in ('university', 'ngo', 'community', 'media', 'employer', 'creator', 'other')),
  status text not null default 'prospect' check (status in ('prospect', 'contacted', 'active', 'declined', 'paused')),
  public_url text check (public_url is null or public_url ~ '^https://'),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.growth_outreach (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references public.growth_partners (id),
  outreach_key text not null unique check (length(outreach_key) between 1 and 120),
  channel text not null check (channel in ('email', 'dm', 'form', 'call', 'meeting', 'other')),
  status text not null default 'planned' check (status in ('planned', 'sent', 'replied', 'agreed', 'declined', 'no_response')),
  decision_id uuid references public.growth_decisions (id),
  summary text check (summary is null or length(summary) <= 2000),
  sent_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_outreach_partner on public.growth_outreach (partner_id);
create index growth_outreach_decision on public.growth_outreach (decision_id) where decision_id is not null;

create table public.growth_hypotheses (
  id uuid primary key default gen_random_uuid(),
  hyp_key text not null unique check (length(hyp_key) between 1 and 120),
  statement text not null check (length(statement) between 1 and 1000),
  demand_object_id uuid references public.growth_demand_objects (id),
  decision_id uuid references public.growth_decisions (id),
  status text not null default 'open' check (status in ('open', 'supported', 'refuted', 'inconclusive', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_hypotheses_demand on public.growth_hypotheses (demand_object_id) where demand_object_id is not null;
create index growth_hypotheses_decision on public.growth_hypotheses (decision_id) where decision_id is not null;

create table public.growth_experiments (
  id uuid primary key default gen_random_uuid(),
  exp_key text not null unique check (length(exp_key) between 1 and 120),
  hypothesis_id uuid not null references public.growth_hypotheses (id),
  name text not null check (length(name) between 1 and 200),
  variants jsonb not null check (jsonb_typeof(variants) = 'array' and jsonb_array_length(variants) between 2 and 8),
  primary_metric text not null check (length(primary_metric) between 1 and 80),
  min_sample int not null default 100 check (min_sample >= 1),
  status text not null default 'planned' check (status in ('planned', 'running', 'stopped', 'completed')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index growth_experiments_hypothesis on public.growth_experiments (hypothesis_id);

create table public.growth_experiment_outcomes (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  variant text not null check (length(variant) between 1 and 80),
  metric text not null check (length(metric) between 1 and 80),
  sample_size int not null check (sample_size >= 0),
  metric_value numeric not null,
  observed_on date not null,
  -- 'supports' / 'refutes' are only accepted when sample_size >= the experiment's min_sample (enforced in the API function).
  result text not null check (result in ('supports', 'refutes', 'inconclusive')),
  created_at timestamptz not null default now(),
  unique (experiment_id, variant, metric, observed_on)
);

do $$
declare t text;
begin
  for t in select unnest(array['growth_referral_events','growth_partners','growth_outreach','growth_hypotheses','growth_experiments','growth_experiment_outcomes']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    execute format('grant select, insert, update on table public.%I to growth_owner', t);
  end loop;
end $$;
