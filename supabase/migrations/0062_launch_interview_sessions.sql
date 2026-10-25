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
