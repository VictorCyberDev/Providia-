-- Production migration provenance restored from supabase_migrations.schema_migrations.
-- This migration is intentionally idempotent because production already applied it as
-- 20261103133952 / growth_intelligence_event_bus_v1 before it was represented in Git.

create table if not exists public.growth_events (
  id uuid primary key default gen_random_uuid(),
  event_name text not null,
  occurred_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text,
  session_id text,
  source text,
  medium text,
  campaign text,
  content text,
  referrer text,
  landing_path text,
  country text,
  institution text,
  education_level text,
  field_of_study text,
  product text,
  surface text,
  object_type text,
  object_id text,
  opportunity_id text,
  tool_id text,
  creator_id text,
  ambassador_id text,
  partner_id text,
  referral_id text,
  experiment_id uuid,
  experiment_variant text,
  growth_run_id uuid references public.growth_runs(id) on delete set null,
  engine_id uuid references public.growth_engine_registry(id) on delete set null,
  value_numeric numeric,
  revenue_minor bigint,
  currency text,
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb,
  constraint growth_events_identity_check check (user_id is not null or anonymous_id is not null),
  constraint growth_events_name_check check (length(btrim(event_name)) > 0)
);

create unique index if not exists growth_events_idempotency_uidx
  on public.growth_events(idempotency_key) where idempotency_key is not null;
create index if not exists growth_events_occurred_idx on public.growth_events(occurred_at desc);
create index if not exists growth_events_user_idx on public.growth_events(user_id, occurred_at desc) where user_id is not null;
create index if not exists growth_events_anonymous_idx on public.growth_events(anonymous_id, occurred_at desc) where anonymous_id is not null;
create index if not exists growth_events_engine_idx on public.growth_events(engine_id, occurred_at desc) where engine_id is not null;
create index if not exists growth_events_run_idx on public.growth_events(growth_run_id, occurred_at desc) where growth_run_id is not null;
create index if not exists growth_events_experiment_idx on public.growth_events(experiment_id, experiment_variant, occurred_at desc) where experiment_id is not null;
create index if not exists growth_events_source_idx on public.growth_events(source, medium, campaign, occurred_at desc);

create table if not exists public.growth_attribution_touches (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.growth_events(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  anonymous_id text,
  touch_kind text not null check (touch_kind in ('first','last','assist','conversion')),
  conversion_event_id uuid references public.growth_events(id) on delete cascade,
  engine_id uuid references public.growth_engine_registry(id) on delete set null,
  growth_run_id uuid references public.growth_runs(id) on delete set null,
  source text,
  medium text,
  campaign text,
  referrer text,
  landing_path text,
  weight numeric not null default 1 check (weight >= 0 and weight <= 1),
  model text not null default 'position_v1',
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists growth_attr_user_idx on public.growth_attribution_touches(user_id, occurred_at desc) where user_id is not null;
create index if not exists growth_attr_anon_idx on public.growth_attribution_touches(anonymous_id, occurred_at desc) where anonymous_id is not null;
create index if not exists growth_attr_conversion_idx on public.growth_attribution_touches(conversion_event_id) where conversion_event_id is not null;
create index if not exists growth_attr_engine_idx on public.growth_attribution_touches(engine_id, occurred_at desc) where engine_id is not null;

create table if not exists public.growth_loop_registry (
  id uuid primary key default gen_random_uuid(),
  loop_key text not null unique,
  name text not null,
  status text not null default 'active' check (status in ('draft','active','paused','retired')),
  objective text not null,
  entry_event text not null,
  activation_event text,
  propagation_event text,
  monetization_event text,
  retention_event text,
  primary_metric text not null,
  secondary_metrics jsonb not null default '[]'::jsonb,
  engine_keys jsonb not null default '[]'::jsonb,
  definition jsonb not null default '{}'::jsonb,
  owner text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.growth_loop_observations (
  id uuid primary key default gen_random_uuid(),
  loop_id uuid not null references public.growth_loop_registry(id) on delete cascade,
  growth_run_id uuid references public.growth_runs(id) on delete set null,
  observed_on date not null default current_date,
  entrants bigint not null default 0,
  activated bigint not null default 0,
  propagated bigint not null default 0,
  signups bigint not null default 0,
  plus_conversions bigint not null default 0,
  revenue_minor bigint not null default 0,
  k_factor numeric,
  activation_rate numeric,
  signup_rate numeric,
  plus_rate numeric,
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(loop_id, observed_on, growth_run_id)
);
create index if not exists growth_loop_obs_date_idx on public.growth_loop_observations(observed_on desc, loop_id);

create table if not exists public.growth_experiment_ledger (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid references public.growth_experiments(id) on delete set null,
  growth_run_id uuid references public.growth_runs(id) on delete set null,
  engine_id uuid references public.growth_engine_registry(id) on delete set null,
  ledger_key text not null unique,
  title text not null,
  hypothesis text not null,
  status text not null default 'draft' check (status in ('draft','preregistered','running','paused','completed','killed')),
  surface text,
  audience jsonb not null default '{}'::jsonb,
  variants jsonb not null default '[]'::jsonb,
  primary_metric text not null,
  secondary_metrics jsonb not null default '[]'::jsonb,
  guardrails jsonb not null default '[]'::jsonb,
  prediction jsonb not null default '{}'::jsonb,
  decision_rule jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  ended_at timestamptz,
  decision text,
  learning text,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists growth_exp_ledger_status_idx on public.growth_experiment_ledger(status, created_at desc);
create index if not exists growth_exp_ledger_engine_idx on public.growth_experiment_ledger(engine_id, created_at desc) where engine_id is not null;

alter table public.growth_events enable row level security;
alter table public.growth_attribution_touches enable row level security;
alter table public.growth_loop_registry enable row level security;
alter table public.growth_loop_observations enable row level security;
alter table public.growth_experiment_ledger enable row level security;

revoke all on table public.growth_events from anon, authenticated;
revoke all on table public.growth_attribution_touches from anon, authenticated;
revoke all on table public.growth_loop_registry from anon, authenticated;
revoke all on table public.growth_loop_observations from anon, authenticated;
revoke all on table public.growth_experiment_ledger from anon, authenticated;

grant all on table public.growth_events to service_role;
grant all on table public.growth_attribution_touches to service_role;
grant all on table public.growth_loop_registry to service_role;
grant all on table public.growth_loop_observations to service_role;
grant all on table public.growth_experiment_ledger to service_role;

insert into public.growth_loop_registry(loop_key,name,objective,entry_event,activation_event,propagation_event,monetization_event,retention_event,primary_metric,secondary_metrics,definition)
values
('opportunity_loop','Opportunity Loop','Turn opportunity discovery into qualified activated students','opportunity_viewed','application_started','opportunity_shared','plus_converted','application_progressed','activated_users','["signup_rate","application_start_rate","plus_rate"]'::jsonb,'{"flow":["opportunity","discovery","personalized_match","application"]}'::jsonb),
('tool_loop','Tool Loop','Turn high-intent problems into personalized Providia activation','tool_started','tool_completed','tool_result_shared','plus_converted','tool_returned','tool_to_signup_rate','["completion_rate","signup_rate","activation_rate"]'::jsonb,'{"flow":["problem_query","free_tool","personalized_result","signup"]}'::jsonb),
('share_loop','Share Loop','Make useful Providia outcomes recruit the next user','share_created','share_opened','referral_signup','plus_converted','recipient_returned','k_factor','["share_open_rate","referral_signup_rate","activation_rate"]'::jsonb,'{"flow":["result","shareable_artifact","recipient","own_result"]}'::jsonb),
('creator_loop','Creator Loop','Scale creators whose audiences become activated students','creator_campaign_viewed','creator_referral_signup','creator_result_shared','plus_converted','creator_reactivated','activated_users_per_creator','["ctr","signup_rate","activation_rate","plus_rate"]'::jsonb,'{"flow":["creator","campaign","students","conversion_data","scale_winner"]}'::jsonb),
('ambassador_loop','Ambassador Loop','Turn campus operators into repeatable distribution nodes','ambassador_campaign_viewed','ambassador_referral_signup','ambassador_mission_shared','plus_converted','ambassador_mission_completed','activated_users_per_ambassador','["signup_rate","mission_completion_rate","plus_rate"]'::jsonb,'{"flow":["campus","mission","students","leaderboard","repeat"]}'::jsonb),
('institution_loop','Institution Loop','Turn cohorts into measurable outcomes and larger cohorts','institution_campaign_viewed','institution_signup','institution_report_shared','plus_converted','institution_user_returned','activated_users_per_institution','["signup_rate","activation_rate","cohort_expansion_rate"]'::jsonb,'{"flow":["organization","cohort","student_outcomes","impact_report","larger_cohort"]}'::jsonb),
('lifecycle_loop','Lifecycle Loop','Use readiness and deadline signals to return students to meaningful action','lifecycle_triggered','application_progressed','application_completed','plus_converted','reactivated','reactivation_rate','["application_progress_rate","completion_rate","plus_rate"]'::jsonb,'{"flow":["signal","return","application","retention"]}'::jsonb),
('founder_loop','Founder Loop','Turn real product intelligence into founder-led distribution','founder_content_published','founder_content_signup','founder_content_shared','plus_converted','founder_audience_returned','activated_users_from_founder','["reach","signup_rate","activation_rate","share_rate"]'::jsonb,'{"flow":["product_insight","founder_content","audience","signup","more_data"]}'::jsonb)
on conflict (loop_key) do update set
  name=excluded.name,
  objective=excluded.objective,
  entry_event=excluded.entry_event,
  activation_event=excluded.activation_event,
  propagation_event=excluded.propagation_event,
  monetization_event=excluded.monetization_event,
  retention_event=excluded.retention_event,
  primary_metric=excluded.primary_metric,
  secondary_metrics=excluded.secondary_metrics,
  definition=excluded.definition,
  updated_at=now();
