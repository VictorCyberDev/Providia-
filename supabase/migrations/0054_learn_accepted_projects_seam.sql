-- 0054_learn_accepted_projects_seam: the read model Learn uses to ask "has this learner had their project for this course version accepted?".
-- Additive. See docs/BRIDGE.md and docs/integration/learn.md section 5.
--
-- Migration order matters: this file (0054) runs BEFORE the mastery tables exist (0055 to 0058), so it can only define the seam's
-- SHAPE. Here the view is an empty, correctly typed stand-in: it answers "no accepted projects", which is the same truth the app
-- already assumes when the view is missing. Migration 0059 replaces it (create or replace, same columns) with the real definition over
-- mastery_submissions and mastery_evaluations. Nothing is copied: the real view reads the immutable submission and decision rows.
--
-- Columns: user_id, course_slug, course_version (what src/lib/learn/project-status.ts reads), plus submission_id, authority and
-- accepted_at for audit. Service role only: Learn reads it on the server; no learner can read or write it.
--
-- Rollback: drop view public.learn_accepted_projects;

create or replace view public.learn_accepted_projects as
  select null::uuid as user_id, null::text as course_slug, null::text as course_version, null::uuid as submission_id, null::text as authority, null::timestamptz as accepted_at
  where false;

revoke all on public.learn_accepted_projects from public, anon, authenticated;
grant select on public.learn_accepted_projects to service_role;
