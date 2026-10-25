-- 0092_twin_events: one read projection of dated learner facts, for the Career Twin's "what changed" (M17). Additive; stores nothing.
--
-- What it is: a VIEW that unions facts other modules already recorded, each with the timestamp THEY recorded:
--   evidence_recorded    a row of the evidence ledger (ref = skill id, detail = evidence kind). Lesson-completed rows are left out because
--                        lesson_passed already says it, one row per lesson, and the Twin groups those per course.
--   lesson_passed        first time a lesson checkpoint was passed (ref = course slug, detail = lesson id)
--   course_started       enrolment (ref = course slug, detail = version)
--   course_completed     server-verified completion (ref = course slug, detail = version)
--   interview_completed  a completed practice interview session (ref = opportunity slug or role id, detail = kind)
-- It never invents or compares values, so "nothing changed" is simply "no rows in the window". It is NOT a source of truth: the ledger and the
-- progress tables stay authoritative, and nothing reads this view to decide completion, evidence or eligibility.
--
-- Access: security_invoker, so row level security on every underlying table decides what is visible. A signed-in learner reads only their own
-- rows; the server (service role) reads one learner's rows by filtering on that learner's authenticated id.
--
-- Rollback: drop view public.twin_events;

create or replace view public.twin_events with (security_invoker = true) as
  select e.user_id, 'evidence_recorded'::text as kind, e.at as occurred_at, e.skill as ref, e.kind as detail
  from public.learner_evidence e
  where e.kind <> 'lesson_completed'
  union all
  select p.user_id, 'lesson_passed', p.first_passed_at, p.slug, p.lesson_id
  from public.learn_lesson_progress p
  where p.passed and p.first_passed_at is not null
  union all
  select n.user_id, 'course_started', n.enrolled_at, n.slug, n.version
  from public.learn_enrollments n
  union all
  select c.user_id, 'course_completed', c.completed_at, c.slug, c.version
  from public.learn_course_completions c
  union all
  select s.user_id, 'interview_completed', s.completed_at, coalesce(s.opportunity_slug, s.role_id, s.kind), s.kind
  from public.launch_interview_sessions s
  where s.status = 'completed' and s.completed_at is not null;

revoke all on public.twin_events from public, anon, authenticated;
grant select on public.twin_events to authenticated, service_role;
