-- 0058_mastery_proof_views: read models over mastery records. Additive; no new stores of proof.
--
--   mastery_latest_decision     the most recent policy decision for each submission (what the learner sees as status)
--   mastery_accepted_artifacts  Passport read model: a learner's accepted artifacts. This is a VIEW over the immutable
--                               submission and decision rows, not a second document store. security_invoker, so RLS applies:
--                               a learner sees only their own rows.
--   mastery_review_queue        submissions awaiting a human reviewer. Service role only (the admin API reads it).
--
-- Rollback: drop view public.mastery_review_queue; drop view public.mastery_accepted_artifacts; drop view public.mastery_latest_decision;

create or replace view public.mastery_latest_decision with (security_invoker = true) as
  select distinct on (e.submission_id) e.submission_id, e.user_id, e.outcome, e.authority, e.score, e.feedback, e.rubric_id, e.rubric_version, e.created_at as decided_at
  from public.mastery_evaluations e
  where e.evaluator_type = 'decision'
  order by e.submission_id, e.created_at desc, e.id desc;

create or replace view public.mastery_accepted_artifacts with (security_invoker = true) as
  select s.id as submission_id, s.user_id, s.task_kind, s.task_id, s.task_version, s.revision_no, s.links, s.file_path, s.created_at as submitted_at,
         d.authority, d.score, d.created_at as accepted_at
  from public.mastery_submissions s
  join public.mastery_evaluations d on d.submission_id = s.id and d.evaluator_type = 'decision' and d.outcome = 'accepted';

create or replace view public.mastery_review_queue as
  select s.id as submission_id, s.user_id, s.task_kind, s.task_id, s.task_version, s.revision_no, s.created_at as submitted_at, l.decided_at as queued_at
  from public.mastery_submissions s
  join public.mastery_latest_decision l on l.submission_id = s.id and l.outcome = 'pending_review';

revoke all on public.mastery_latest_decision, public.mastery_accepted_artifacts, public.mastery_review_queue from public, anon, authenticated;
grant select on public.mastery_latest_decision, public.mastery_accepted_artifacts to authenticated;
grant select on public.mastery_latest_decision, public.mastery_accepted_artifacts, public.mastery_review_queue to service_role;
