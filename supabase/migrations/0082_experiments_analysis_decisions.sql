-- M28: analysis snapshots, decisions, decision evidence and learning artifacts. All append-only.
--
-- An analysis snapshot freezes the numbers a recommendation was based on (counts, statistics, reasons, the definition hash it
-- was computed against). A decision is recorded against a snapshot and may cite growth_demand_observations ids; it is mirrored
-- into the M18 growth_decisions log when observations are cited. A learning artifact is the deterministic "what we learned".
-- Rollback: drop table public.experiment_learnings, public.experiment_decision_observations, public.experiment_decisions, public.experiment_analyses.

create table public.experiment_analyses (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  taken_at timestamptz not null default clock_timestamp(),
  as_of timestamptz not null,
  definition_hash text not null,
  recommendation text not null check (recommendation in ('ship', 'stop', 'extend', 'inconclusive')),
  blocking boolean not null default false,
  is_interim boolean not null default false,
  information_fraction numeric not null check (information_fraction between 0 and 1),
  winner text,
  reason_codes text[] not null default '{}',
  reasons jsonb not null default '[]'::jsonb check (jsonb_typeof(reasons) = 'array'),
  counts jsonb not null check (jsonb_typeof(counts) = 'object'),
  result jsonb not null check (jsonb_typeof(result) = 'object'),
  check (recommendation <> 'ship' or (winner is not null and not blocking))
);
create index experiment_analyses_experiment on public.experiment_analyses (experiment_id, taken_at desc);

create table public.experiment_decisions (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  analysis_id uuid not null references public.experiment_analyses (id),
  decision text not null check (decision in ('ship', 'stop', 'extend', 'inconclusive')),
  override_reason text check (override_reason is null or length(override_reason) >= 20),
  hypothesis_outcome text not null check (hypothesis_outcome in ('supported', 'refuted', 'inconclusive')),
  growth_decision_id uuid references public.growth_decisions (id),
  decided_by text not null default 'operator' check (length(decided_by) between 1 and 120),
  decided_at timestamptz not null default clock_timestamp(),
  unique (analysis_id, decision)
);
create index experiment_decisions_experiment on public.experiment_decisions (experiment_id, decided_at desc);
create index experiment_decisions_growth on public.experiment_decisions (growth_decision_id) where growth_decision_id is not null;

create table public.experiment_decision_observations (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.experiment_decisions (id),
  observation_id uuid not null references public.growth_demand_observations (id),
  unique (decision_id, observation_id)
);
create index experiment_decision_observations_obs on public.experiment_decision_observations (observation_id);

create table public.experiment_learnings (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  decision_id uuid not null unique references public.experiment_decisions (id),
  area text check (area is null or area in ('search', 'product', 'learning', 'conversion', 'distribution', 'referrals', 'partnerships')),
  surface text not null,
  kind text not null check (kind in ('adopt_variant', 'keep_control', 'needs_more_data', 'invalid_experiment', 'guardrail_stop', 'no_conclusion')),
  statement text not null check (length(statement) between 1 and 4000),
  conclusive boolean not null,
  hypothesis_outcome text not null check (hypothesis_outcome in ('supported', 'refuted', 'inconclusive')),
  winner text,
  effect jsonb,
  demand_object_id uuid references public.growth_demand_objects (id),
  created_at timestamptz not null default now(),
  check (not conclusive or kind in ('adopt_variant', 'keep_control'))
);
create index experiment_learnings_experiment on public.experiment_learnings (experiment_id);
create index experiment_learnings_demand on public.experiment_learnings (demand_object_id) where demand_object_id is not null;

do $$
declare t text;
begin
  for t in select unnest(array['experiment_analyses', 'experiment_decisions', 'experiment_decision_observations', 'experiment_learnings']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy experiments_owner_rw on public.%I for all to experiments_owner using (true) with check (true)', t);
    execute format('grant select, insert on table public.%I to experiments_owner', t);
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.experiments_forbid_mutation()', t || '_append_only', t);
  end loop;
end $$;
