-- 0059_mastery_course_tasks: course projects and course simulations as mastery task kinds, and the real learn_accepted_projects view. Additive.
--
-- Task kinds
--   course_project / course_simulation: the applied tasks of a course (content/courses/<slug>.json). The task id encodes the course
--   version: <slug>-<major>-<minor>-<patch>. A submission for 1.0.0 therefore has a different task id from one for 1.1.0, the
--   per-task revision chain and the "already accepted" rule apply per version, and acceptance for 1.0.0 counts for nothing in 1.1.0.
--   The integrity guard, the append-only evaluations and the policy are unchanged: acceptance still needs hard checks passed and either
--   a reviewer approval from someone other than the learner or an independent artifact check (course rubrics have none, so reviewer only).
--
-- View learn_accepted_projects (replaces the empty stand-in from 0054, same columns)
--   One row per learner and course version whose course PROJECT has an accepted decision. Derived from the immutable rows; the slug and
--   version are read from the task id and task_version, and a row only counts when they agree (task_id = slug || '-' || version with dots as dashes).
--   Not security_invoker on purpose: Learn reads it as the service role, and no other role is granted access.
--
-- Rollback: recreate the empty stand-in from 0054; alter table public.mastery_submissions drop constraint mastery_submissions_task_kind_check;
--           alter table public.mastery_submissions add constraint mastery_submissions_task_kind_check check (task_kind in ('project', 'simulation'));
--           (rollback of the constraint needs no course_* rows to exist)

alter table public.mastery_submissions drop constraint if exists mastery_submissions_task_kind_check;
alter table public.mastery_submissions add constraint mastery_submissions_task_kind_check check (task_kind in ('project', 'simulation', 'course_project', 'course_simulation'));

-- Course task ids must carry the version they were submitted for: the binding the view and the revision chain rely on.
alter table public.mastery_submissions drop constraint if exists mastery_course_task_id_has_version;
alter table public.mastery_submissions add constraint mastery_course_task_id_has_version check (
  task_kind not in ('course_project', 'course_simulation') or task_id like '%-' || replace(task_version, '.', '-')
);

create or replace view public.learn_accepted_projects as
  select distinct on (s.user_id, s.task_id)
         s.user_id,
         left(s.task_id, char_length(s.task_id) - char_length(s.task_version) - 1) as course_slug,
         s.task_version as course_version,
         s.id as submission_id,
         d.authority,
         d.created_at as accepted_at
  from public.mastery_submissions s
  join public.mastery_evaluations d on d.submission_id = s.id and d.evaluator_type = 'decision' and d.outcome = 'accepted' and d.authority in ('rubric', 'reviewer')
  where s.task_kind = 'course_project'
    and s.task_id like '%-' || replace(s.task_version, '.', '-')
  order by s.user_id, s.task_id, d.created_at asc;

revoke all on public.learn_accepted_projects from public, anon, authenticated;
grant select on public.learn_accepted_projects to service_role;
