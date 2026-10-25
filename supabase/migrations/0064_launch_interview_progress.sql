-- 0064_launch_interview_progress: per-competency improvement points for interview practice. Additive.
--
-- A view over DETERMINISTIC evaluations only (never the optional AI feedback, which cannot carry a number). It runs with the caller's
-- rights (security_invoker), so row level security on the underlying tables decides what a learner sees: their own points and nobody else's.
-- The trend itself (improving, steady, declining, not enough data) is computed in src/domain/launch/interview-progress.ts.
--
-- Rollback: drop view public.launch_interview_progress;

create or replace view public.launch_interview_progress with (security_invoker = true) as
  select e.user_id, r.competency, r.set_id, r.question_id, r.session_id, e.created_at as evaluated_at, e.score
  from public.launch_interview_evaluations e
  join public.launch_interview_responses r on r.id = e.response_id and r.user_id = e.user_id
  where e.evaluator = 'deterministic';

revoke all on public.launch_interview_progress from public, anon, authenticated;
grant select on public.launch_interview_progress to authenticated, service_role;
