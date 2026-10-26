-- 0063_launch_interview_evaluations: what was found about each practice answer. Additive.
--
-- Two kinds of row, with different powers:
--   deterministic  coverage of the rubric by rules in src/domain/launch/interview-eval.ts. Carries the only number (score, 0 to 1).
--   ai_feedback    OPTIONAL advice from a model. Untrusted: the database refuses a score on it, so AI output can never enter the trend
--                  or anything numeric, and it is marked advisory. It is never a skill level, never evidence.
-- One row of each kind per answer at most. Rows are append-only. Writes are service-role only; learners read their own rows.
--
-- The evidence ledger (0045) is not referenced here. Practice never produces skill evidence.
--
-- Rollback: drop table public.launch_interview_evaluations;

create table if not exists public.launch_interview_evaluations (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null,
  user_id uuid not null,
  evaluator text not null check (evaluator in ('deterministic', 'ai_feedback')),
  eval_version text not null check (eval_version ~ '^\d+\.\d+\.\d+$'),
  set_version text check (set_version is null or set_version ~ '^\d+\.\d+\.\d+$'),
  score numeric(4,3) check (score is null or (score >= 0 and score <= 1)),
  band text check (band is null or band in ('thorough', 'partial', 'thin', 'too-short')),
  criteria jsonb not null default '{}'::jsonb check (octet_length(criteria::text) <= 20000),
  feedback jsonb not null default '{}'::jsonb check (octet_length(feedback::text) <= 8000),
  provider text check (provider is null or char_length(provider) <= 40),
  advisory boolean not null,
  created_at timestamptz not null default now(),
  foreign key (response_id, user_id) references public.launch_interview_responses (id, user_id) on delete cascade,
  unique (response_id, evaluator),
  constraint launch_eval_deterministic_has_number check (evaluator <> 'deterministic' or (score is not null and band is not null and provider is null and advisory = false)),
  constraint launch_eval_ai_has_no_number check (evaluator <> 'ai_feedback' or (score is null and band is null and provider is not null and advisory = true))
);
create index if not exists launch_evals_user_created on public.launch_interview_evaluations (user_id, created_at desc);
create index if not exists launch_evals_response on public.launch_interview_evaluations (response_id);

alter table public.launch_interview_evaluations enable row level security;
revoke all on public.launch_interview_evaluations from public, anon, authenticated;
grant select on public.launch_interview_evaluations to authenticated;
grant select, insert on public.launch_interview_evaluations to service_role;
drop policy if exists launch_evals_own_select on public.launch_interview_evaluations;
create policy launch_evals_own_select on public.launch_interview_evaluations for select to authenticated using (user_id = (select auth.uid()));

drop trigger if exists launch_evals_no_update on public.launch_interview_evaluations;
create trigger launch_evals_no_update before update on public.launch_interview_evaluations for each row execute function public.launch_interview_immutable();
