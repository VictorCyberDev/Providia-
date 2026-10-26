-- 0055_mastery_assessment_attempts: server-scored assessment attempts. Additive.
--
-- A learner never writes here. The server scores the answers with src/domain/mastery/scorer.ts (deterministic) and
-- inserts the attempt with the service role. Attempts are immutable. Passing records `assessment_passed` evidence in
-- the 0045 ledger through record_learner_evidence; this table is the audit trail of the attempt, not a skills table.
--
-- Rollback: drop table public.mastery_assessment_attempts;

create table if not exists public.mastery_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  assessment_id text not null check (assessment_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  assessment_version text not null check (assessment_version ~ '^\d+\.\d+\.\d+$'),
  answers jsonb not null check (octet_length(answers::text) <= 60000),
  results jsonb not null,
  score numeric not null check (score >= 0 and score <= 1),
  threshold numeric not null check (threshold > 0 and threshold <= 1),
  passed boolean not null,
  created_at timestamptz not null default now(),
  -- the stored verdict must agree with the stored numbers
  constraint mastery_attempt_verdict_consistent check (passed = (score + 0.000000001 >= threshold))
);
create index if not exists mastery_attempts_user on public.mastery_assessment_attempts (user_id, assessment_id, created_at desc);

alter table public.mastery_assessment_attempts enable row level security;
revoke all on public.mastery_assessment_attempts from public, anon, authenticated;
grant select on public.mastery_assessment_attempts to authenticated;
grant select, insert on public.mastery_assessment_attempts to service_role;
drop policy if exists mastery_attempts_own_select on public.mastery_assessment_attempts;
create policy mastery_attempts_own_select on public.mastery_assessment_attempts for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.mastery_reject_update() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'mastery records are append-only'; end $$;
drop trigger if exists mastery_attempts_no_update on public.mastery_assessment_attempts;
create trigger mastery_attempts_no_update before update on public.mastery_assessment_attempts for each row execute function public.mastery_reject_update();
