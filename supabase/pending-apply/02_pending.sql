-- ===== 0056_mastery_submissions_evaluations =====
begin;
-- 0056_mastery_submissions_evaluations: project/simulation submissions, append-only evaluations, revisions. Additive.
--
-- Model
--   mastery_submissions   one row per submitted revision. A resubmission is a NEW row (parent_id -> previous); prior rows
--                         are immutable. Identical content from the same learner for the same task is not stored twice.
--   mastery_evaluations   append-only log of what evaluated a submission: deterministic checks, an AI PROPOSAL, a human
--                         reviewer verdict, a learner's request for review, and the policy DECISION. Only a decision row
--                         with outcome 'accepted' may lead to evidence, and the database itself refuses an accepted
--                         decision that lacks the signals the policy requires (defence in depth; the policy is in
--                         src/domain/mastery/policy.ts).
--
-- Writes are service-role only. Learners read their own rows. A learner can never accept their own work: reviewer rows
-- and 'reviewer' decisions are refused when reviewer_id = submission owner.
--
-- Rollback: drop view public.mastery_accepted_artifacts; drop function public.mastery_links_ok(text[]); drop function public.mastery_create_submission(uuid,text,text,text,jsonb,text[],text,text,integer);
--           drop table public.mastery_evaluations; drop table public.mastery_submissions;

-- CHECK constraints cannot hold subqueries, so the link rule is an immutable function.
create or replace function public.mastery_links_ok(p_links text[]) returns boolean language sql immutable set search_path = pg_catalog as $$
  select coalesce(bool_and(l ~ '^https://[^/\s@]+\.[^/\s@]+(/\S*)?$' and char_length(l) <= 500), true) from unnest(p_links) as l
$$;

create table if not exists public.mastery_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_kind text not null check (task_kind in ('project', 'simulation')),
  task_id text not null check (task_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  task_version text not null check (task_version ~ '^\d+\.\d+\.\d+$'),
  revision_no integer not null check (revision_no >= 1),
  parent_id uuid references public.mastery_submissions (id) on delete set null,
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 60000),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  links text[] not null default '{}' check (cardinality(links) <= 10),
  -- optional private file in the 'mastery-artifacts' bucket, path <user_id>/<file>; reached only through short-lived signed URLs
  file_path text check (file_path is null or (char_length(file_path) <= 300 and file_path like user_id::text || '/%')),
  file_mime text check (file_mime is null or file_mime in ('application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/markdown', 'text/csv', 'application/json')),
  file_size integer check (file_size is null or (file_size > 0 and file_size <= 5242880)),
  created_at timestamptz not null default now(),
  constraint mastery_links_https check (public.mastery_links_ok(links)),
  constraint mastery_file_all_or_none check ((file_path is null) = (file_mime is null) and (file_path is null) = (file_size is null))
);
create unique index if not exists mastery_submissions_revision on public.mastery_submissions (user_id, task_kind, task_id, revision_no);
create unique index if not exists mastery_submissions_no_replay on public.mastery_submissions (user_id, task_kind, task_id, content_hash);
create index if not exists mastery_submissions_parent on public.mastery_submissions (parent_id);

create table if not exists public.mastery_evaluations (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.mastery_submissions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  evaluator_type text not null check (evaluator_type in ('deterministic', 'ai_proposal', 'reviewer', 'review_request', 'decision')),
  evaluator_ref text check (evaluator_ref is null or char_length(evaluator_ref) <= 120),
  reviewer_id uuid references auth.users (id) on delete set null,
  rubric_id text not null,
  rubric_version text not null check (rubric_version ~ '^\d+\.\d+\.\d+$'),
  -- per-criterion results: checks (id, passed, detail) or judged scores (id -> 0..1)
  criteria jsonb not null default '{}'::jsonb check (octet_length(criteria::text) <= 40000),
  hard_passed boolean,
  independent_passed boolean,
  verdict text check (verdict in ('approve', 'revise', 'reject')),
  outcome text check (outcome in ('accepted', 'needs_revision', 'pending_review', 'rejected')),
  authority text check (authority in ('rubric', 'reviewer')),
  score numeric check (score is null or (score >= 0 and score <= 1)),
  feedback jsonb not null default '{}'::jsonb check (octet_length(feedback::text) <= 20000),
  -- clock_timestamp, not now(): rows written in one transaction must still order strictly ("latest decision")
  created_at timestamptz not null default clock_timestamp(),
  constraint mastery_eval_shape check (
    (evaluator_type = 'deterministic' and hard_passed is not null and independent_passed is not null and outcome is null) or
    (evaluator_type = 'ai_proposal' and outcome is null and verdict is null) or
    (evaluator_type = 'reviewer' and reviewer_id is not null and verdict is not null and outcome is null) or
    (evaluator_type = 'review_request' and outcome is null) or
    (evaluator_type = 'decision' and outcome is not null and score is not null and ((outcome = 'accepted') = (authority is not null)))
  )
);
create index if not exists mastery_evaluations_submission on public.mastery_evaluations (submission_id, created_at);
create index if not exists mastery_evaluations_user on public.mastery_evaluations (user_id);
create index if not exists mastery_evaluations_reviewer on public.mastery_evaluations (reviewer_id);
-- at most one deterministic row per submission and at most one accepted decision (accepted is final)
create unique index if not exists mastery_eval_one_deterministic on public.mastery_evaluations (submission_id) where evaluator_type = 'deterministic';
create unique index if not exists mastery_eval_one_accepted on public.mastery_evaluations (submission_id) where evaluator_type = 'decision' and outcome = 'accepted';

alter table public.mastery_submissions enable row level security;
alter table public.mastery_evaluations enable row level security;
revoke all on public.mastery_submissions, public.mastery_evaluations from public, anon, authenticated;
grant select on public.mastery_submissions to authenticated;
grant select, insert on public.mastery_submissions to service_role;
grant select, insert on public.mastery_evaluations to service_role;
-- learners read their own submissions and the evaluation rows that explain them; reviewer rows (who reviewed) stay server-side,
-- the reviewer's note reaches the learner through the decision row's feedback.
grant select on public.mastery_evaluations to authenticated;
drop policy if exists mastery_submissions_own_select on public.mastery_submissions;
create policy mastery_submissions_own_select on public.mastery_submissions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists mastery_evaluations_own_select on public.mastery_evaluations;
create policy mastery_evaluations_own_select on public.mastery_evaluations for select to authenticated using (user_id = (select auth.uid()) and evaluator_type <> 'reviewer');

drop trigger if exists mastery_submissions_no_update on public.mastery_submissions;
create trigger mastery_submissions_no_update before update on public.mastery_submissions for each row execute function public.mastery_reject_update();
drop trigger if exists mastery_evaluations_no_update on public.mastery_evaluations;
create trigger mastery_evaluations_no_update before update on public.mastery_evaluations for each row execute function public.mastery_reject_update();

-- Integrity of evaluation rows. Runs for every insert, whoever inserts.
create or replace function public.mastery_evaluation_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare s public.mastery_submissions; det public.mastery_evaluations;
begin
  select * into s from public.mastery_submissions where id = new.submission_id;
  if s.id is null then raise exception 'unknown submission'; end if;
  if new.user_id <> s.user_id then raise exception 'evaluation user must be the submission owner'; end if;
  if new.evaluator_type = 'reviewer' and new.reviewer_id = s.user_id then raise exception 'a learner cannot review their own work'; end if;
  if new.evaluator_type = 'decision' then
    if exists (select 1 from public.mastery_evaluations where submission_id = new.submission_id and evaluator_type = 'decision' and outcome = 'accepted') then
      raise exception 'an accepted decision is final';
    end if;
    if new.outcome = 'accepted' then
      select * into det from public.mastery_evaluations where submission_id = new.submission_id and evaluator_type = 'deterministic';
      if det.id is null or det.hard_passed is not true then raise exception 'cannot accept: hard checks have not passed'; end if;
      if new.authority = 'reviewer' then
        if not exists (select 1 from public.mastery_evaluations r where r.submission_id = new.submission_id and r.evaluator_type = 'reviewer' and r.verdict = 'approve' and r.reviewer_id is not null and r.reviewer_id <> s.user_id) then
          raise exception 'cannot accept with reviewer authority without a reviewer approval';
        end if;
      elsif new.authority = 'rubric' then
        if det.independent_passed is not true then raise exception 'cannot accept with rubric authority without an independent artifact check'; end if;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists mastery_evaluations_guard on public.mastery_evaluations;
create trigger mastery_evaluations_guard before insert on public.mastery_evaluations for each row execute function public.mastery_evaluation_guard();

-- Create the next revision of a learner's submission atomically.
--   identical content already stored      -> returns that row, created = false (replay-safe)
--   a previous revision exists            -> allowed only when its latest decision is needs_revision or rejected
create or replace function public.mastery_create_submission(
  p_user uuid, p_kind text, p_task text, p_version text, p_content jsonb, p_links text[], p_file_path text, p_file_mime text, p_file_size integer
) returns table (id uuid, revision_no integer, created boolean)
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_hash text; v_prev public.mastery_submissions; v_last text; v_new uuid;
begin
  v_hash := encode(sha256(convert_to(p_content::text || coalesce(array_to_string(p_links, ','), '') || coalesce(p_file_path, ''), 'UTF8')), 'hex');
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_kind || ':' || p_task, 0));
  select * into v_prev from public.mastery_submissions s where s.user_id = p_user and s.task_kind = p_kind and s.task_id = p_task and s.content_hash = v_hash;
  if v_prev.id is not null then return query select v_prev.id, v_prev.revision_no, false; return; end if;
  select * into v_prev from public.mastery_submissions s where s.user_id = p_user and s.task_kind = p_kind and s.task_id = p_task order by s.revision_no desc limit 1;
  if v_prev.id is not null then
    select e.outcome into v_last from public.mastery_evaluations e where e.submission_id = v_prev.id and e.evaluator_type = 'decision' order by e.created_at desc, e.id desc limit 1;
    if v_last is null then raise exception 'resubmission_blocked: the previous revision is still being evaluated'; end if;
    if v_last = 'accepted' then raise exception 'resubmission_blocked: this work was already accepted'; end if;
    if v_last = 'pending_review' then raise exception 'resubmission_blocked: this work is waiting for a human review'; end if;
  end if;
  insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, parent_id, content, content_hash, links, file_path, file_mime, file_size)
  values (p_user, p_kind, p_task, p_version, coalesce(v_prev.revision_no, 0) + 1, v_prev.id, p_content, v_hash, coalesce(p_links, '{}'), p_file_path, p_file_mime, p_file_size)
  returning mastery_submissions.id into v_new;
  return query select v_new, coalesce(v_prev.revision_no, 0) + 1, true;
end $$;
revoke all on function public.mastery_create_submission(uuid,text,text,text,jsonb,text[],text,text,integer) from public, anon, authenticated;
grant execute on function public.mastery_create_submission(uuid,text,text,text,jsonb,text[],text,text,integer) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000010', '0056_mastery_submissions_evaluations') on conflict do nothing;
commit;

-- ===== 0057_mastery_simulation_runs_storage =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000011', '0057_mastery_simulation_runs_storage') on conflict do nothing;
commit;

-- ===== 0058_mastery_proof_views =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000012', '0058_mastery_proof_views') on conflict do nothing;
commit;

-- ===== 0059_mastery_course_tasks =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000013', '0059_mastery_course_tasks') on conflict do nothing;
commit;

-- ===== 0060_launch_career_opportunities =====
begin;
-- 0060_launch_career_opportunities: career-linked opportunity kinds and the career requirement model on the cycle. Additive.
--
-- 1. The programme kind vocabulary learns two kinds: 'apprenticeship' and 'job'. Nothing else about M2 changes; the helper that derives a kind
--    from a collected record is re-declared with the same behaviour plus the new kinds (and the 'research_placement' alias).
-- 2. public.opportunity_career_requirements: one row per cycle, holding what the official source STATES about skills and hard requirements
--    (work authorization, location, languages, degree, experience, compensation). Every fact is {"state":"known","value":...} or
--    {"state":"unknown"}: the database refuses anything else, so a missing fact can never be stored as a default. It extends the cycle; it is
--    not a second opportunity table. It is filled from collected_opportunities.record->'career' by a trigger that can never block collection.
--
-- Server-only like the rest of the M2 graph: no client grants. RLS is on.
--
-- Rollback: drop trigger collected_opportunities_career_sync on public.collected_opportunities;
--           drop function private.sync_career_requirements(); drop table public.opportunity_career_requirements;
--           drop function private.launch_known_shape(jsonb); drop function private.launch_skills_ok(jsonb);
--           (the widened kind constraint and helper are backwards compatible: existing rows use the old kinds only)

alter table public.opportunity_programmes drop constraint if exists opportunity_programmes_kind;
alter table public.opportunity_programmes add constraint opportunity_programmes_kind check (kind = any (array[
  'scholarship','bursary','fellowship','grant','award','competition','internship',
  'graduate_programme','traineeship','apprenticeship','job','accelerator','research_opportunity','exchange',
  'training','conference','other'
]));

create or replace function private.opportunity_domain_kind(p_record jsonb)
returns text
language plpgsql
immutable
set search_path = pg_catalog
as $$
declare
  explicit text := lower(coalesce(p_record->'domain'->>'kind', ''));
  source_type text := lower(coalesce(p_record->>'type', ''));
  t text := lower(coalesce(p_record->>'title', '') || ' ' || coalesce(p_record->>'shortTitle', ''));
  kinds text[] := array['scholarship','bursary','fellowship','grant','award','competition','internship','graduate_programme','traineeship','apprenticeship','job','accelerator','research_opportunity','exchange','training','conference','other'];
begin
  if explicit = any (kinds) then
    return explicit;
  end if;
  if source_type = 'graduate_program' or source_type = 'graduate-programme' then return 'graduate_programme'; end if;
  if source_type = 'research' or source_type = 'research_placement' then return 'research_opportunity'; end if;
  if source_type = any (kinds) then return source_type; end if;
  if t ~ '(^|[^a-z0-9])bursar(y|ies)([^a-z0-9]|$)' then return 'bursary'; end if;
  if t ~ '(^|[^a-z0-9])fellow(ship)?s?([^a-z0-9]|$)' then return 'fellowship'; end if;
  if t ~ '(^|[^a-z0-9])intern(ship)?s?([^a-z0-9]|$)' then return 'internship'; end if;
  if t ~ '(^|[^a-z0-9])apprentice(ship)?s?([^a-z0-9]|$)' then return 'apprenticeship'; end if;
  if t ~ '(^|[^a-z0-9])trainee(ship)?s?([^a-z0-9]|$)' then return 'traineeship'; end if;
  if t ~ '(^|[^a-z0-9])accelerator([^a-z0-9]|$)' then return 'accelerator'; end if;
  if t ~ '(^|[^a-z0-9])(exchange|mobility)([^a-z0-9]|$)' then return 'exchange'; end if;
  if t ~ '(^|[^a-z0-9])conference([^a-z0-9]|$)' then return 'conference'; end if;
  if t ~ '(^|[^a-z0-9])(training|bootcamp|academy)([^a-z0-9]|$)' then return 'training'; end if;
  if t ~ '(^|[^a-z0-9])(prize|competition|challenge|contest|hackathon|olympiad)([^a-z0-9]|$)' then return 'competition'; end if;
  if t ~ '(^|[^a-z0-9])grants?([^a-z0-9]|$)' then return 'grant'; end if;
  if t ~ '(^|[^a-z0-9])awards?([^a-z0-9]|$)' and t !~ 'scholar' then return 'award'; end if;
  if t ~ '(^|[^a-z0-9])(scholarships?|studentships?)([^a-z0-9]|$)' or t ~ 'tuition waiver|financial aid' then return 'scholarship'; end if;
  if t ~ 'graduate (programme|program)' then return 'graduate_programme'; end if;
  if t ~ '(^|[^a-z0-9])research([^a-z0-9]|$)' then return 'research_opportunity'; end if;
  return 'other';
end;
$$;
revoke all on function private.opportunity_domain_kind(jsonb) from public, anon, authenticated;

-- A Known field: exactly {"state":"unknown"} or {"state":"known","value":<non-null>}.
create or replace function private.launch_known_shape(v jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select v is not null
    and jsonb_typeof(v) = 'object'
    and (
      (v ->> 'state' = 'unknown' and not (v ? 'value') and (select count(*) from jsonb_object_keys(v)) = 1)
      or (v ->> 'state' = 'known' and v ? 'value' and jsonb_typeof(v -> 'value') <> 'null' and (select count(*) from jsonb_object_keys(v)) = 2)
    )
$$;
revoke all on function private.launch_known_shape(jsonb) from public, anon, authenticated;

-- CHECK constraints cannot hold subqueries, so the skills rule is an immutable function.
create or replace function private.launch_skills_ok(v jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select v ->> 'state' = 'unknown'
    or (
      jsonb_typeof(v -> 'value') = 'array'
      and not exists (
        select 1 from jsonb_array_elements(v -> 'value') s
        where jsonb_typeof(s) <> 'object'
           or s ->> 'strength' not in ('hard', 'preferred')
           or s ->> 'level' not in ('exposed', 'learning', 'practised', 'assessed', 'demonstrated', 'validated')
           or s ->> 'skill' !~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'
      )
    )
$$;
revoke all on function private.launch_skills_ok(jsonb) from public, anon, authenticated;

create table if not exists public.opportunity_career_requirements (
  cycle_id text primary key references public.opportunity_cycles (id) on update cascade on delete cascade,
  role_ids text[] not null default '{}' check (cardinality(role_ids) <= 20),
  skills jsonb not null default '{"state":"unknown"}'::jsonb,
  work_authorization jsonb not null default '{"state":"unknown"}'::jsonb,
  location jsonb not null default '{"state":"unknown"}'::jsonb,
  languages jsonb not null default '{"state":"unknown"}'::jsonb,
  degree jsonb not null default '{"state":"unknown"}'::jsonb,
  experience jsonb not null default '{"state":"unknown"}'::jsonb,
  compensation jsonb not null default '{"state":"unknown"}'::jsonb,
  stated_skills_text text check (stated_skills_text is null or char_length(stated_skills_text) <= 1000),
  -- fields of the source record that were malformed and therefore stored as unknown
  invalid_fields text[] not null default '{}',
  synced_at timestamptz not null default now(),
  constraint career_req_skills_shape check (private.launch_known_shape(skills)),
  constraint career_req_work_auth_shape check (private.launch_known_shape(work_authorization)),
  constraint career_req_location_shape check (private.launch_known_shape(location)),
  constraint career_req_languages_shape check (private.launch_known_shape(languages)),
  constraint career_req_degree_shape check (private.launch_known_shape(degree)),
  constraint career_req_experience_shape check (private.launch_known_shape(experience)),
  constraint career_req_compensation_shape check (private.launch_known_shape(compensation)),
  -- known skills must be an array of {skill, level, strength} with a real strength and level
  constraint career_req_skills_content check (private.launch_skills_ok(skills))
);

alter table public.opportunity_career_requirements enable row level security;
revoke all on public.opportunity_career_requirements from public, anon, authenticated;
grant select, insert, update, delete on public.opportunity_career_requirements to service_role;

-- Fills the table from collected_opportunities.record->'career'. Malformed fields become unknown and are listed in invalid_fields.
-- Never raises: like the M2 domain sync, it must not block collection or publication.
create or replace function private.sync_career_requirements() returns trigger
language plpgsql security definer set search_path = public, private, pg_catalog as $$
declare
  c jsonb := new.record -> 'career';
  unknown constant jsonb := '{"state":"unknown"}';
  bad text[] := '{}';
  f text;
  v jsonb;
  vals jsonb := '{}';
  roles text[] := '{}';
begin
  begin
    if new.domain_cycle_id is null then
      return new;
    end if;
    if c is null or jsonb_typeof(c) <> 'object' then
      delete from public.opportunity_career_requirements where cycle_id = new.domain_cycle_id;
      return new;
    end if;
    foreach f in array array['skills', 'workAuthorization', 'location', 'languages', 'degree', 'experience', 'compensation'] loop
      v := c -> f;
      if v is null then
        vals := vals || jsonb_build_object(f, unknown);
      elsif private.launch_known_shape(v) then
        vals := vals || jsonb_build_object(f, v);
      else
        vals := vals || jsonb_build_object(f, unknown);
        bad := array_append(bad, f);
      end if;
    end loop;
    if jsonb_typeof(c -> 'roleIds') = 'array' then
      select coalesce(array_agg(x), '{}') into roles from jsonb_array_elements_text(c -> 'roleIds') x where x ~ '^[a-z0-9]+(-[a-z0-9]+)*$';
    end if;
    begin
      insert into public.opportunity_career_requirements as r (cycle_id, role_ids, skills, work_authorization, location, languages, degree, experience, compensation, stated_skills_text, invalid_fields, synced_at)
      values (new.domain_cycle_id, roles, vals -> 'skills', vals -> 'workAuthorization', vals -> 'location', vals -> 'languages', vals -> 'degree', vals -> 'experience', vals -> 'compensation',
              left(nullif(c ->> 'statedSkillsText', ''), 1000), bad, now())
      on conflict (cycle_id) do update set role_ids = excluded.role_ids, skills = excluded.skills, work_authorization = excluded.work_authorization,
        location = excluded.location, languages = excluded.languages, degree = excluded.degree, experience = excluded.experience,
        compensation = excluded.compensation, stated_skills_text = excluded.stated_skills_text, invalid_fields = excluded.invalid_fields, synced_at = now();
    exception when check_violation then
      -- skills content failed the stricter check: keep everything else, store skills as unknown and say so
      insert into public.opportunity_career_requirements as r (cycle_id, role_ids, skills, work_authorization, location, languages, degree, experience, compensation, stated_skills_text, invalid_fields, synced_at)
      values (new.domain_cycle_id, roles, unknown, vals -> 'workAuthorization', vals -> 'location', vals -> 'languages', vals -> 'degree', vals -> 'experience', vals -> 'compensation',
              left(nullif(c ->> 'statedSkillsText', ''), 1000), array_append(bad, 'skills'), now())
      on conflict (cycle_id) do update set role_ids = excluded.role_ids, skills = excluded.skills, work_authorization = excluded.work_authorization,
        location = excluded.location, languages = excluded.languages, degree = excluded.degree, experience = excluded.experience,
        compensation = excluded.compensation, stated_skills_text = excluded.stated_skills_text, invalid_fields = excluded.invalid_fields, synced_at = now();
    end;
  exception when others then
    null;
  end;
  return new;
end;
$$;
revoke all on function private.sync_career_requirements() from public, anon, authenticated;

drop trigger if exists collected_opportunities_career_sync on public.collected_opportunities;
create trigger collected_opportunities_career_sync
after insert or update of record, domain_cycle_id
on public.collected_opportunities
for each row execute function private.sync_career_requirements();

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000014', '0060_launch_career_opportunities') on conflict do nothing;
commit;

-- ===== 0061_launch_profiles =====
begin;
-- 0061_launch_profiles: the facts a learner states about themselves that career hard requirements are checked against. Additive.
--
-- This is the learner's own statement (right to work, languages, experience, completed degree, willingness to relocate, preferred work
-- modes). It is not evidence of skill and is never used as such: skill evidence lives only in the 0045 ledger. NULL means "not said",
-- which is different from an empty answer, and the matching code keeps them apart.
--
-- RLS: a learner reads, writes and deletes only their own row. There is no way to address another learner's row.
--
-- Rollback: drop table public.launch_profiles;

create table if not exists public.launch_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  right_to_work text[] check (right_to_work is null or (cardinality(right_to_work) <= 30 and array_to_string(right_to_work, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$')),
  languages jsonb check (
    languages is null
    or (jsonb_typeof(languages) = 'array' and jsonb_array_length(languages) <= 20 and octet_length(languages::text) <= 2000)
  ),
  experience_months integer check (experience_months is null or experience_months between 0 and 600),
  completed_degree text check (completed_degree is null or completed_degree in ('none', 'secondary', 'undergraduate', 'postgraduate')),
  willing_to_relocate boolean,
  work_modes text[] check (work_modes is null or (work_modes <@ array['on_site', 'hybrid', 'remote']::text[] and cardinality(work_modes) <= 3)),
  paid_only boolean,
  updated_at timestamptz not null default now()
);

alter table public.launch_profiles enable row level security;
revoke all on public.launch_profiles from public, anon, authenticated;
grant select, insert, update, delete on public.launch_profiles to authenticated;
grant select, insert, update, delete on public.launch_profiles to service_role;

drop policy if exists launch_profiles_own_select on public.launch_profiles;
create policy launch_profiles_own_select on public.launch_profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists launch_profiles_own_insert on public.launch_profiles;
create policy launch_profiles_own_insert on public.launch_profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists launch_profiles_own_update on public.launch_profiles;
create policy launch_profiles_own_update on public.launch_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists launch_profiles_own_delete on public.launch_profiles;
create policy launch_profiles_own_delete on public.launch_profiles for delete to authenticated using (user_id = (select auth.uid()));

create or replace function public.launch_profiles_touch() returns trigger language plpgsql set search_path = pg_catalog as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists launch_profiles_touch on public.launch_profiles;
create trigger launch_profiles_touch before update on public.launch_profiles for each row execute function public.launch_profiles_touch();

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000015', '0061_launch_profiles') on conflict do nothing;
commit;

-- ===== 0062_launch_interview_sessions =====
begin;
-- 0062_launch_interview_sessions: interview practice sessions and the answers given in them. Additive.
--
-- Practice storage only. Nothing here is skill evidence and nothing here may become skill evidence: the learner evidence ledger
-- (0045) is written by other code paths under their own rules, and no function or trigger in 0062-0064 touches it.
--
--   launch_interview_sessions   one practice session: which questions were planned (from the authored sets) and its state.
--   launch_interview_responses  one answer per planned question per session. The session and user must match (composite foreign key),
--                               the question must belong to the session's plan, and the session must still be active.
--
-- Writes are service-role only: the server validates the question against the authored content and stores the answer. A learner can
-- read their own rows and delete their own sessions (their practice data is theirs to erase; deleting cascades to answers and
-- evaluations). No policy exposes another learner's rows.
--
-- Rollback: drop table public.launch_interview_responses; drop table public.launch_interview_sessions;
--           drop function public.launch_interview_response_guard();

create table if not exists public.launch_interview_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('role', 'behavioural', 'scholarship')),
  role_id text check (role_id is null or role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  opportunity_slug text check (opportunity_slug is null or opportunity_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- the planned questions: [{ "setId", "questionId", "competency" }]
  plan jsonb not null check (jsonb_typeof(plan) = 'array' and jsonb_array_length(plan) between 1 and 12 and octet_length(plan::text) <= 8000),
  rotation integer not null default 0 check (rotation >= 0),
  status text not null default 'active' check (status in ('active', 'completed', 'abandoned')),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint launch_session_role_has_role check ((kind = 'role') = (role_id is not null)),
  constraint launch_session_completed_has_time check ((status = 'completed') = (completed_at is not null)),
  -- lets responses reference (session, user) together so an answer can never be attached to someone else's session
  constraint launch_session_id_user unique (id, user_id)
);
create index if not exists launch_sessions_user_created on public.launch_interview_sessions (user_id, created_at desc);

create table if not exists public.launch_interview_responses (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  user_id uuid not null,
  set_id text not null check (set_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  question_id text not null check (question_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  competency text not null check (char_length(competency) between 1 and 80),
  answer text not null check (char_length(answer) between 1 and 8000),
  word_count integer not null check (word_count between 0 and 2000),
  duration_seconds integer check (duration_seconds is null or duration_seconds between 0 and 3600),
  created_at timestamptz not null default now(),
  foreign key (session_id, user_id) references public.launch_interview_sessions (id, user_id) on delete cascade,
  unique (session_id, question_id),
  -- lets evaluations reference (response, user) together
  constraint launch_response_id_user unique (id, user_id)
);
create index if not exists launch_responses_user_created on public.launch_interview_responses (user_id, created_at desc);
create index if not exists launch_responses_session on public.launch_interview_responses (session_id);

alter table public.launch_interview_sessions enable row level security;
alter table public.launch_interview_responses enable row level security;
revoke all on public.launch_interview_sessions, public.launch_interview_responses from public, anon, authenticated;
grant select, delete on public.launch_interview_sessions to authenticated;
grant select on public.launch_interview_responses to authenticated;
grant select, insert, update, delete on public.launch_interview_sessions, public.launch_interview_responses to service_role;

drop policy if exists launch_sessions_own_select on public.launch_interview_sessions;
create policy launch_sessions_own_select on public.launch_interview_sessions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists launch_sessions_own_delete on public.launch_interview_sessions;
create policy launch_sessions_own_delete on public.launch_interview_sessions for delete to authenticated using (user_id = (select auth.uid()));
drop policy if exists launch_responses_own_select on public.launch_interview_responses;
create policy launch_responses_own_select on public.launch_interview_responses for select to authenticated using (user_id = (select auth.uid()));

-- Integrity of a new answer: the session is active, the question is in the session's plan, and the competency is the plan's.
create or replace function public.launch_interview_response_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare s record;
begin
  select status, plan into s from public.launch_interview_sessions where id = new.session_id and user_id = new.user_id;
  if not found then raise exception 'launch: no such session for this learner'; end if;
  if s.status <> 'active' then raise exception 'launch: the session is not active'; end if;
  if not exists (
    select 1 from jsonb_array_elements(s.plan) p
    where p ->> 'questionId' = new.question_id and p ->> 'setId' = new.set_id and p ->> 'competency' = new.competency
  ) then
    raise exception 'launch: the question is not part of this session''s plan';
  end if;
  return new;
end $$;
drop trigger if exists launch_response_guard on public.launch_interview_responses;
create trigger launch_response_guard before insert on public.launch_interview_responses for each row execute function public.launch_interview_response_guard();

-- Answers are immutable once stored; a session may only move forward (active -> completed or abandoned).
create or replace function public.launch_interview_immutable() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'launch: interview answers are append-only'; end $$;
drop trigger if exists launch_responses_no_update on public.launch_interview_responses;
create trigger launch_responses_no_update before update on public.launch_interview_responses for each row execute function public.launch_interview_immutable();

create or replace function public.launch_interview_session_guard() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if old.status <> 'active' then raise exception 'launch: a finished session cannot change'; end if;
  if new.user_id <> old.user_id or new.plan <> old.plan or new.kind <> old.kind or new.created_at <> old.created_at then
    raise exception 'launch: a session''s owner and plan cannot change';
  end if;
  return new;
end $$;
drop trigger if exists launch_session_guard on public.launch_interview_sessions;
create trigger launch_session_guard before update on public.launch_interview_sessions for each row execute function public.launch_interview_session_guard();

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000016', '0062_launch_interview_sessions') on conflict do nothing;
commit;

-- ===== 0063_launch_interview_evaluations =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000017', '0063_launch_interview_evaluations') on conflict do nothing;
commit;

-- ===== 0064_launch_interview_progress =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000018', '0064_launch_interview_progress') on conflict do nothing;
commit;

-- ===== 0065_growth_core =====
begin;
-- M18 Growth Runtime core: runs, sources, signals, market cells, demand objects, observations, decisions, audit, idempotency.
--
-- Safety boundary: every growth_* table is reachable only through the service role or through the growth_api_* function set
-- (0069). Those functions are SECURITY DEFINER and owned by the dedicated role growth_owner, which has grants on growth_*
-- tables ONLY. It has no privilege on authentication, payments, subscriptions, eligibility, learner evidence, certificates,
-- profiles, referrals or opportunity tables, so even a bug in the functions cannot mutate them.
-- Rollback: drop the growth_* tables and growth_* functions, then drop role growth_owner. Nothing outside growth_* is altered
-- except the additive referrals columns in 0067.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'growth_owner') then
    create role growth_owner nologin noinherit;
  end if;
end $$;
grant usage on schema public to growth_owner;
-- The migrating role must be able to hand function ownership to growth_owner (needed for SECURITY DEFINER ownership in 0068/0069).
do $$ begin
  begin execute format('grant growth_owner to %I', current_user); exception when others then null; end;
end $$;

-- ───────────────────────── sources of signals ─────────────────────────
create table public.growth_sources (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  kind text not null check (kind in ('internal', 'external')),
  name text not null,
  status text not null default 'connected' check (status in ('connected', 'adapter_defined', 'disabled')),
  note text,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Honest registry: 'adapter_defined' means the interface exists but no real, permitted data source is connected.
insert into public.growth_sources (slug, kind, name, status, note) values
  ('internal.analytics', 'internal', 'First-party analytics events (cookieless, daily visitor hash)', 'connected', 'analytics_events; aggregate only, k >= 5'),
  ('internal.user_state', 'internal', 'Aggregates of synced user state (saves, applications, reminders)', 'connected', 'k >= 5 distinct users per cell; no per-user output'),
  ('internal.referrals', 'internal', 'Referral funnel counts', 'connected', 'aggregate counts per day and channel; no identities'),
  ('internal.learning', 'internal', 'Learning and career activity aggregates', 'connected', 'feature-detected: learner_evidence; other tables when they exist'),
  ('internal.search_terms', 'internal', 'Normalised on-site search terms with result bucket', 'connected', 'requires the producer change in docs/integration/growth.md before any data exists'),
  ('internal.content', 'internal', 'Content and distribution performance recorded by the operator', 'connected', 'growth_distribution_results'),
  ('external.sitemap', 'external', 'Own public sitemap (indexable URL inventory)', 'connected', 'public data, no secret'),
  ('external.search_console', 'external', 'Search demand and indexing (Search Console)', 'adapter_defined', 'source not connected: needs OAuth credentials we do not have'),
  ('external.bing_webmaster', 'external', 'Search demand and indexing (Bing Webmaster)', 'adapter_defined', 'source not connected: needs an API key we do not have'),
  ('external.provider_changes', 'external', 'Provider and programme changes', 'adapter_defined', 'source not connected: owned by the opportunity engine (M3); no feed wired here'),
  ('external.distribution_performance', 'external', 'Per-channel distribution analytics', 'adapter_defined', 'source not connected: channel credentials not held by this repo'),
  ('external.partner_responses', 'external', 'Partner replies', 'adapter_defined', 'source not connected: recorded manually through record_outreach');

-- ───────────────────────── runs (resumable) ─────────────────────────
create table public.growth_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique check (run_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  kind text not null check (kind in ('daily', 'weekly', 'adhoc')),
  status text not null default 'running' check (status in ('running', 'paused', 'completed', 'failed', 'abandoned')),
  plan jsonb not null default '[]'::jsonb check (jsonb_typeof(plan) = 'array'),
  steps_done text[] not null default '{}',
  cursor jsonb not null default '{}'::jsonb check (jsonb_typeof(cursor) = 'object'),
  operator_label text,
  error text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index growth_runs_status_started on public.growth_runs (status, started_at desc);

-- ───────────────────────── market cells ─────────────────────────
create table public.growth_market_cells (
  id uuid primary key default gen_random_uuid(),
  cell_key text not null unique,
  country text,
  destination text,
  field text,
  audience text,
  created_at timestamptz not null default now(),
  check (coalesce(country, destination, field, audience) is not null)
);

-- ───────────────────────── signals ─────────────────────────
create table public.growth_signals (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.growth_sources (id),
  signal_key text not null check (length(signal_key) between 1 and 300),
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{0,59}$'),
  occurred_on date not null,
  window_days int not null default 1 check (window_days between 1 and 400),
  market_cell_id uuid references public.growth_market_cells (id),
  dims jsonb not null default '{}'::jsonb check (jsonb_typeof(dims) = 'object'),
  value numeric not null,
  distinct_users int check (distinct_users is null or distinct_users >= 0),
  user_derived boolean not null default false,
  run_id uuid references public.growth_runs (id),
  created_at timestamptz not null default now(),
  unique (source_id, signal_key),
  -- k-anonymity backstop: a user-derived cell can never be stored with fewer than 5 distinct users.
  check (not user_derived or distinct_users >= 5)
);
create index growth_signals_kind_day on public.growth_signals (kind, occurred_on desc);
create index growth_signals_cell on public.growth_signals (market_cell_id) where market_cell_id is not null;
create index growth_signals_run on public.growth_signals (run_id) where run_id is not null;

-- ───────────────────────── demand objects and observations ─────────────────────────
create table public.growth_demand_objects (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique check (length(dedupe_key) between 1 and 400),
  intent text not null check (length(intent) between 1 and 200),
  audience text not null default 'unknown',
  geography text not null default 'unknown',
  lifecycle_stage text not null default 'unknown'
    check (lifecycle_stage in ('discover', 'evaluate', 'prepare', 'apply', 'decide', 'arrive', 'grow', 'unknown')),
  related_entity_type text not null default 'none'
    check (related_entity_type in ('none', 'opportunity', 'provider', 'programme', 'skill', 'course', 'country', 'field')),
  related_entity_id text,
  market_cell_id uuid references public.growth_market_cells (id),
  status text not null default 'active' check (status in ('active', 'dormant', 'retired')),
  priority_score numeric check (priority_score is null or priority_score >= 0),
  score_breakdown jsonb check (score_breakdown is null or jsonb_typeof(score_breakdown) = 'object'),
  scored_at timestamptz,
  first_seen_at timestamptz not null default now(),
  last_observed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((related_entity_type = 'none') = (related_entity_id is null))
);
create index growth_demand_objects_priority on public.growth_demand_objects (priority_score desc nulls last) where status = 'active';
create index growth_demand_objects_cell on public.growth_demand_objects (market_cell_id) where market_cell_id is not null;

create table public.growth_demand_observations (
  id uuid primary key default gen_random_uuid(),
  demand_object_id uuid not null references public.growth_demand_objects (id),
  signal_id uuid references public.growth_signals (id),
  obs_key text not null check (length(obs_key) between 1 and 300),
  metric text not null check (metric in ('searches', 'zero_results', 'views', 'saves', 'applications', 'conversions', 'referrals', 'content_gap', 'external_mention', 'other')),
  value numeric not null check (value >= 0),
  distinct_users int check (distinct_users is null or distinct_users >= 5),
  observed_on date not null,
  source_id uuid not null references public.growth_sources (id),
  evidence jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object'),
  created_at timestamptz not null default now(),
  unique (demand_object_id, obs_key)
);
create index growth_demand_observations_signal on public.growth_demand_observations (signal_id) where signal_id is not null;
create index growth_demand_observations_source on public.growth_demand_observations (source_id);
create index growth_demand_observations_day on public.growth_demand_observations (demand_object_id, observed_on desc);

-- ───────────────────────── decisions (append-only) and the evidence behind each ─────────────────────────
create table public.growth_decisions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.growth_runs (id),
  kind text not null check (kind in ('create_content', 'update_content', 'distribute', 'pause', 'experiment', 'outreach', 'hold', 'no_action', 'other')),
  subject_type text not null check (subject_type in ('demand_object', 'content_asset', 'content_version', 'channel', 'partner', 'experiment', 'market_cell', 'other')),
  subject_id text,
  summary text not null check (length(summary) between 1 and 500),
  rationale text not null check (length(rationale) between 1 and 4000),
  outcome jsonb not null default '{}'::jsonb check (jsonb_typeof(outcome) = 'object'),
  -- A decision with no supporting signal must say so; only hold / no_action may do that.
  no_evidence_reason text,
  decided_by text not null default 'operator',
  decided_at timestamptz not null default now()
);
create index growth_decisions_run on public.growth_decisions (run_id) where run_id is not null;
create index growth_decisions_at on public.growth_decisions (decided_at desc);

create table public.growth_decision_evidence (
  id uuid primary key default gen_random_uuid(),
  decision_id uuid not null references public.growth_decisions (id),
  observation_id uuid references public.growth_demand_observations (id),
  signal_id uuid references public.growth_signals (id),
  note text,
  created_at timestamptz not null default now(),
  check (observation_id is not null or signal_id is not null)
);
create index growth_decision_evidence_decision on public.growth_decision_evidence (decision_id);
create index growth_decision_evidence_obs on public.growth_decision_evidence (observation_id) where observation_id is not null;
create index growth_decision_evidence_sig on public.growth_decision_evidence (signal_id) where signal_id is not null;
create unique index growth_decision_evidence_unique on public.growth_decision_evidence
  (decision_id, coalesce(observation_id, '00000000-0000-0000-0000-000000000000'::uuid), coalesce(signal_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ───────────────────────── idempotency and audit ─────────────────────────
create table public.growth_idempotency (
  verb text not null,
  idem_key text not null check (length(idem_key) between 8 and 128),
  request_hash text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (verb, idem_key)
);

create table public.growth_audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  verb text not null,
  idem_key text,
  outcome text not null check (outcome in ('ok', 'replayed', 'rejected', 'error', 'rate_limited')),
  http_status int,
  request_hash text,
  detail jsonb not null default '{}'::jsonb
);
create index growth_audit_log_at on public.growth_audit_log (at desc);

-- Append-only: decisions, their evidence and the audit log can never be updated or deleted.
create or replace function public.growth_forbid_mutation() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'raise_exception';
end $$;
create trigger growth_decisions_append_only before update or delete on public.growth_decisions
  for each row execute function public.growth_forbid_mutation();
create trigger growth_decision_evidence_append_only before update or delete on public.growth_decision_evidence
  for each row execute function public.growth_forbid_mutation();
create trigger growth_audit_log_append_only before update or delete on public.growth_audit_log
  for each row execute function public.growth_forbid_mutation();

-- ───────────────────────── RLS and grants ─────────────────────────
-- RLS on, no anon/authenticated policy. Only growth_owner (the owner of the growth_api_* functions) gets a policy;
-- service_role bypasses RLS. Later growth migrations repeat this block for their own tables.
do $$
declare t text;
begin
  for t in select unnest(array['growth_sources','growth_runs','growth_market_cells','growth_signals','growth_demand_objects',
    'growth_demand_observations','growth_decisions','growth_decision_evidence','growth_idempotency','growth_audit_log']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    if t in ('growth_decisions', 'growth_decision_evidence', 'growth_audit_log') then
      execute format('grant select, insert on table public.%I to growth_owner', t);
    else
      execute format('grant select, insert, update on table public.%I to growth_owner', t);
    end if;
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000019', '0065_growth_core') on conflict do nothing;
commit;

-- ===== 0066_growth_content_distribution =====
begin;
-- M18 Growth Runtime: content assets, versions, sources, internal links, distribution jobs and results.
-- Content here is marketing/editorial output. It never stores or alters verified opportunity facts: a version cites its
-- sources (content_sources) and an unsourced version cannot be approved (enforced in growth_api_approve_content_version).
-- Rollback: drop the six growth_content_* / growth_distribution_* / growth_internal_links tables.

create table public.growth_content_assets (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{0,119}$'),
  kind text not null check (kind in ('guide', 'explainer', 'checklist', 'post', 'newsletter', 'landing', 'tool_page', 'other')),
  title text not null check (length(title) between 1 and 200),
  audience text not null default 'unknown',
  locale text not null default 'en' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  demand_object_id uuid references public.growth_demand_objects (id),
  decision_id uuid references public.growth_decisions (id),
  status text not null default 'active' check (status in ('active', 'retired')),
  created_at timestamptz not null default now()
);
create index growth_content_assets_demand on public.growth_content_assets (demand_object_id) where demand_object_id is not null;
create index growth_content_assets_decision on public.growth_content_assets (decision_id) where decision_id is not null;

create table public.growth_content_versions (
  id uuid primary key default gen_random_uuid(),
  asset_id uuid not null references public.growth_content_assets (id),
  version int not null check (version >= 1),
  status text not null default 'draft' check (status in ('draft', 'review', 'approved', 'published', 'retired')),
  title text not null check (length(title) between 1 and 200),
  summary text,
  body text not null check (length(body) between 1 and 200000),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by text,
  unique (asset_id, version),
  check ((status in ('approved', 'published')) = (approved_at is not null) or status in ('retired'))
);

create table public.growth_content_sources (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.growth_content_versions (id),
  source_type text not null check (source_type in ('opportunity_cycle', 'official_url', 'growth_signal', 'internal_page', 'other')),
  ref text not null check (length(ref) between 1 and 500),
  url text check (url is null or url ~ '^https://'),
  note text,
  created_at timestamptz not null default now(),
  unique (version_id, source_type, ref)
);

create table public.growth_internal_links (
  id uuid primary key default gen_random_uuid(),
  from_asset_id uuid not null references public.growth_content_assets (id),
  to_path text not null check (to_path ~ '^/[A-Za-z0-9/_\-.#?=&%]*$' and length(to_path) <= 300),
  anchor_text text not null check (length(anchor_text) between 1 and 200),
  rel_kind text not null default 'related' check (rel_kind in ('related', 'source', 'next_step', 'tool')),
  created_at timestamptz not null default now(),
  unique (from_asset_id, to_path)
);

create table public.growth_distribution_jobs (
  id uuid primary key default gen_random_uuid(),
  content_version_id uuid not null references public.growth_content_versions (id),
  channel text not null check (channel in ('web', 'x', 'linkedin', 'whatsapp', 'telegram', 'email_newsletter', 'partner', 'other')),
  status text not null default 'queued' check (status in ('queued', 'claimed', 'sent', 'failed', 'cancelled')),
  scheduled_for timestamptz not null default now(),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  attempts int not null default 0 check (attempts >= 0),
  decision_id uuid references public.growth_decisions (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (content_version_id, channel, scheduled_for)
);
create index growth_distribution_jobs_queue on public.growth_distribution_jobs (status, scheduled_for);
create index growth_distribution_jobs_decision on public.growth_distribution_jobs (decision_id) where decision_id is not null;

create table public.growth_distribution_results (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.growth_distribution_jobs (id),
  outcome text not null check (outcome in ('sent', 'failed', 'metrics')),
  external_ref text,
  metrics jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  error text,
  recorded_at timestamptz not null default now()
);
create index growth_distribution_results_job on public.growth_distribution_results (job_id, recorded_at desc);

do $$
declare t text;
begin
  for t in select unnest(array['growth_content_assets','growth_content_versions','growth_content_sources','growth_internal_links',
    'growth_distribution_jobs','growth_distribution_results']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('create policy growth_owner_rw on public.%I for all to growth_owner using (true) with check (true)', t);
    execute format('grant select, insert, update on table public.%I to growth_owner', t);
  end loop;
end $$;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000020', '0066_growth_content_distribution') on conflict do nothing;
commit;

