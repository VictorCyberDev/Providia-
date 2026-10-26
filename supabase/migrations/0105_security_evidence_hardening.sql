-- 0105_security_evidence_hardening: closes four findings of the evidence/learning/mastery security review
-- (docs/SECURITY_REVIEW_EVIDENCE.md). Additive: new objects, plus CREATE OR REPLACE of one function whose behaviour is only tightened.
--
--   S-01  Interview practice limits were counted from rows a learner may delete (0062 grants DELETE on launch_interview_sessions, which
--         cascades to answers). Deleting your own sessions reset "20 sessions / 80 answers a day", so the limit on AI feedback calls could be
--         bypassed at will. The limits now count an append-only ledger (launch_rate_events) the learner cannot touch.
--   S-02  Mastery assessment attempts were limited by "count, then insert" in application code: parallel requests all passed the count, so
--         "5 attempts a day" was not enforced, and per-item feedback makes unlimited attempts equal to learning the key. The count and the
--         insert now happen in one function under a per-learner advisory lock. Project and simulation submissions get the same treatment
--         through a BEFORE INSERT trigger (12 an hour), so the AI judge cannot be driven in parallel past its limit.
--   S-03  declare_skill (callable by any signed-in learner straight through PostgREST, bypassing the API's framework check) accepted any
--         string of the right shape without limit. It now accepts only the four skill areas and at most 200 self-declarations per learner,
--         so a learner cannot bloat their own ledger until it hides real evidence (the server reads the first 5000 rows).
--   S-04  career_goals accepted unlimited rows through direct inserts (RLS allows own rows). A BEFORE INSERT trigger caps a learner at 50.
--
-- Rollback: drop trigger launch_rate_note_session on public.launch_interview_sessions; drop trigger launch_rate_note_answer on public.launch_interview_responses;
--           drop function public.launch_rate_note(); drop table public.launch_rate_events;
--           drop function public.mastery_record_attempt(uuid,text,text,jsonb,jsonb,numeric,numeric,boolean,integer);
--           drop trigger mastery_submission_rate_guard on public.mastery_submissions; drop function public.mastery_submission_rate_guard();
--           drop trigger career_goals_cap on public.career_goals; drop function public.career_goals_cap();
--           re-apply declare_skill from 0045.

-- ---------------------------------------------------------------- S-01
create table if not exists public.launch_rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('session', 'answer')),
  at timestamptz not null default now()
);
create index if not exists launch_rate_events_lookup on public.launch_rate_events (user_id, kind, at desc);
alter table public.launch_rate_events enable row level security;
revoke all on public.launch_rate_events from public, anon, authenticated;
grant select, insert on public.launch_rate_events to service_role;
-- no policy: no client can read or write the ledger

-- Counts what was actually started or answered, even if the learner later deletes the session. Rows older than two days are pruned.
create or replace function public.launch_rate_note() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.launch_rate_events (user_id, kind) values (new.user_id, case tg_table_name when 'launch_interview_sessions' then 'session' else 'answer' end);
  delete from public.launch_rate_events where user_id = new.user_id and at < now() - interval '2 days';
  return new;
end $$;
revoke all on function public.launch_rate_note() from public, anon, authenticated;
drop trigger if exists launch_rate_note_session on public.launch_interview_sessions;
create trigger launch_rate_note_session after insert on public.launch_interview_sessions for each row execute function public.launch_rate_note();
drop trigger if exists launch_rate_note_answer on public.launch_interview_responses;
create trigger launch_rate_note_answer after insert on public.launch_interview_responses for each row execute function public.launch_rate_note();

-- Carry over what already exists so the limits do not reset on deploy.
insert into public.launch_rate_events (user_id, kind, at)
  select s.user_id, 'session', s.created_at from public.launch_interview_sessions s where s.created_at > now() - interval '2 days';
insert into public.launch_rate_events (user_id, kind, at)
  select r.user_id, 'answer', r.created_at from public.launch_interview_responses r where r.created_at > now() - interval '2 days';

-- ---------------------------------------------------------------- S-02
create or replace function public.mastery_record_attempt(
  p_user uuid, p_assessment text, p_version text, p_answers jsonb, p_results jsonb, p_score numeric, p_threshold numeric, p_passed boolean, p_max_per_day integer
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare n integer; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':mastery-assessment:' || p_assessment, 0));
  select count(*) into n from public.mastery_assessment_attempts where user_id = p_user and assessment_id = p_assessment and created_at > now() - interval '24 hours';
  if n >= p_max_per_day then raise exception 'rate_limited: assessment attempt limit reached, try again later'; end if;
  insert into public.mastery_assessment_attempts (user_id, assessment_id, assessment_version, answers, results, score, threshold, passed)
  values (p_user, p_assessment, p_version, p_answers, p_results, p_score, p_threshold, p_passed) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.mastery_record_attempt(uuid,text,text,jsonb,jsonb,numeric,numeric,boolean,integer) from public, anon, authenticated;
grant execute on function public.mastery_record_attempt(uuid,text,text,jsonb,jsonb,numeric,numeric,boolean,integer) to service_role;

create or replace function public.mastery_submission_rate_guard() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':mastery-submissions-hour', 0));
  if (select count(*) from public.mastery_submissions s where s.user_id = new.user_id and s.created_at > now() - interval '1 hour') >= 12 then
    raise exception 'rate_limited: too many submissions this hour; try again later';
  end if;
  return new;
end $$;
drop trigger if exists mastery_submission_rate_guard on public.mastery_submissions;
create trigger mastery_submission_rate_guard before insert on public.mastery_submissions for each row execute function public.mastery_submission_rate_guard();

-- ---------------------------------------------------------------- S-03
create or replace function public.declare_skill(p_skill text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid; v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if p_skill is null or split_part(p_skill, '.', 1) not in ('ai', 'sw', 'lead', 'career') then raise exception 'unknown skill area'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':declare-skill', 0));
  if not exists (select 1 from public.learner_evidence e where e.user_id = v_uid and e.skill = p_skill and e.kind = 'self_declared')
     and (select count(*) from public.learner_evidence e where e.user_id = v_uid and e.kind = 'self_declared') >= 200 then
    raise exception 'declaration limit reached';
  end if;
  insert into public.learner_evidence (user_id, skill, kind, authority, source_ref)
  values (v_uid, p_skill, 'self_declared', 'learner', 'self')
  on conflict (user_id, skill, kind, coalesce(source_ref, '')) do nothing
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.declare_skill(text) from public, anon;
grant execute on function public.declare_skill(text) to authenticated;

-- ---------------------------------------------------------------- S-04
create or replace function public.career_goals_cap() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  if (select count(*) from public.career_goals g where g.user_id = new.user_id) >= 50 then raise exception 'career goal limit reached'; end if;
  return new;
end $$;
drop trigger if exists career_goals_cap on public.career_goals;
create trigger career_goals_cap before insert on public.career_goals for each row execute function public.career_goals_cap();
