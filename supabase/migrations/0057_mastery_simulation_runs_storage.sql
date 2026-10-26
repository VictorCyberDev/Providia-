-- 0057_mastery_simulation_runs_storage: work-simulation runs and the private artifact bucket. Additive.
--
-- A run holds a learner's in-progress stage answers for one simulation version. It is mutable only until it is
-- submitted; submitting creates a mastery_submissions row (task_kind 'simulation') and locks the run. Authored simulation
-- content lives in content/simulations/<id>.json and is loaded server-side; nothing about the answer key is in the database.
--
-- Bucket 'mastery-artifacts' is private. Learners have NO write policy: files are uploaded by the server after type and
-- size checks, and are only ever reached through short-lived signed URLs issued to the owner or an admin reviewer.
--
-- Rollback: drop table public.mastery_simulation_runs; delete from storage.buckets where id = 'mastery-artifacts';

create table if not exists public.mastery_simulation_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  simulation_id text not null check (simulation_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  simulation_version text not null check (simulation_version ~ '^\d+\.\d+\.\d+$'),
  answers jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object' and octet_length(answers::text) <= 60000),
  submission_id uuid references public.mastery_submissions (id) on delete set null,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint mastery_run_submitted_has_submission check (submitted_at is null or submission_id is not null)
);
-- one open run per learner per simulation
create unique index if not exists mastery_runs_one_open on public.mastery_simulation_runs (user_id, simulation_id) where submitted_at is null;
create index if not exists mastery_runs_submission on public.mastery_simulation_runs (submission_id);

alter table public.mastery_simulation_runs enable row level security;
revoke all on public.mastery_simulation_runs from public, anon, authenticated;
grant select on public.mastery_simulation_runs to authenticated;
grant select, insert, update on public.mastery_simulation_runs to service_role;
drop policy if exists mastery_runs_own_select on public.mastery_simulation_runs;
create policy mastery_runs_own_select on public.mastery_simulation_runs for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.mastery_run_guard() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if old.submitted_at is not null then raise exception 'a submitted simulation run is immutable'; end if;
  if new.user_id <> old.user_id or new.simulation_id <> old.simulation_id or new.simulation_version <> old.simulation_version then raise exception 'run identity is immutable'; end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists mastery_runs_guard on public.mastery_simulation_runs;
create trigger mastery_runs_guard before update on public.mastery_simulation_runs for each row execute function public.mastery_run_guard();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mastery-artifacts', 'mastery-artifacts', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown', 'text/csv', 'application/json'])
on conflict (id) do nothing;
drop policy if exists "mastery artifacts own read" on storage.objects;
create policy "mastery artifacts own read" on storage.objects for select to authenticated using (bucket_id = 'mastery-artifacts' and (storage.foldername(name))[1] = auth.uid()::text);
