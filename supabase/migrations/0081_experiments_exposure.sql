-- M28: exposures, metric events, idempotency and audit for experiments.
--
-- Privacy: nothing here stores a raw user or anonymous id. `subject_hash` is sha256(experiment salt : subject), computed
-- server-side, so it is not linkable across experiments and adds no new personal data. Metric events are accepted only for
-- an already-exposed subject, on a declared metric, and are counted only after the first exposure.
-- Rollback: drop table public.experiment_metric_events, public.experiment_exposures, public.experiment_idempotency, public.experiment_audit_log.

create table public.experiment_exposures (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null references public.growth_experiments (id),
  subject_hash text not null check (subject_hash ~ '^[0-9a-f]{64}$'),
  variant text not null check (length(variant) between 1 and 40),
  first_exposed_at timestamptz not null default now(),
  unique (experiment_id, subject_hash)
);
create index experiment_exposures_variant on public.experiment_exposures (experiment_id, variant);

create table public.experiment_metric_events (
  id uuid primary key default gen_random_uuid(),
  experiment_id uuid not null,
  subject_hash text not null,
  metric text not null check (metric ~ '^[a-z][a-z0-9_]{1,59}$'),
  occurred_at timestamptz not null default now(),
  unique (experiment_id, subject_hash, metric),
  foreign key (experiment_id, subject_hash) references public.experiment_exposures (experiment_id, subject_hash)
);
create index experiment_metric_events_metric on public.experiment_metric_events (experiment_id, metric);

create table public.experiment_idempotency (
  verb text not null,
  idem_key text not null check (length(idem_key) between 8 and 128),
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (verb, idem_key)
);

create table public.experiment_audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  verb text not null,
  idem_key text,
  outcome text not null check (outcome in ('ok', 'replayed', 'rejected', 'error', 'rate_limited')),
  http_status int,
  request_hash text,
  detail jsonb not null default '{}'::jsonb
);
create index experiment_audit_log_at on public.experiment_audit_log (at desc);

create or replace function public.experiments_forbid_mutation() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'raise_exception';
end $$;
create trigger experiment_audit_log_append_only before update or delete on public.experiment_audit_log
  for each row execute function public.experiments_forbid_mutation();
create trigger experiment_metric_events_no_update before update on public.experiment_metric_events
  for each row execute function public.experiments_forbid_mutation();
create trigger experiment_exposures_no_update before update on public.experiment_exposures
  for each row execute function public.experiments_forbid_mutation();

do $$
declare t text;
begin
  for t in select unnest(array['experiment_exposures', 'experiment_metric_events', 'experiment_idempotency', 'experiment_audit_log']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy experiments_owner_rw on public.%I for all to experiments_owner using (true) with check (true)', t);
  end loop;
end $$;
grant select, insert on table public.experiment_exposures to experiments_owner;
grant select, insert on table public.experiment_metric_events to experiments_owner;
grant select, insert on table public.experiment_idempotency to experiments_owner;
grant select, insert on table public.experiment_audit_log to experiments_owner;
-- Retention only: raw exposure/event rows of finished experiments can be purged (the analysis snapshots keep the counts).
grant delete on table public.experiment_exposures, public.experiment_metric_events to experiments_owner;
