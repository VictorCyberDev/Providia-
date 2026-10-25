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
