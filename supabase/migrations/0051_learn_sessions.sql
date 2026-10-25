-- 0051_learn_sessions: learning sessions and last position (M14.5). Additive.
--
-- A learning session is a run of activity on one course version: a new session starts when the previous one was idle for more than
-- 30 minutes. It records when it started, when the learner was last active and which lessons they opened. It does NOT claim to measure
-- time on task (a page open in a background tab is indistinguishable from reading), so no "minutes studied" figure is derived from it.
--
-- Rollback: drop function public.learn_touch(uuid,text,text,text); drop table public.learn_learning_sessions;

create table if not exists public.learn_learning_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  started_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  touches integer not null default 1 check (touches >= 1),
  lessons_viewed text[] not null default '{}',
  foreign key (slug, version) references public.learn_course_versions (slug, version)
);
create index if not exists learn_learning_sessions_user on public.learn_learning_sessions (user_id, slug, version, last_active_at desc);
create index if not exists learn_learning_sessions_course on public.learn_learning_sessions (slug, version);

alter table public.learn_learning_sessions enable row level security;
revoke all on public.learn_learning_sessions from public, anon, authenticated;
grant select on public.learn_learning_sessions to authenticated, service_role;
drop policy if exists learn_learning_sessions_own_select on public.learn_learning_sessions;
create policy learn_learning_sessions_own_select on public.learn_learning_sessions for select to authenticated using (user_id = (select auth.uid()));

-- Opens or extends the learner's session and moves their resume position. Only for an existing enrollment; returns false otherwise.
create or replace function public.learn_touch(p_user uuid, p_slug text, p_version text, p_lesson_id text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; s public.learn_learning_sessions;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found or not (p_lesson_id = any (v.lesson_ids)) then return false; end if;
  if not exists (select 1 from public.learn_enrollments where user_id = p_user and slug = p_slug and version = p_version) then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':session:' || p_slug, 0));
  update public.learn_enrollments set last_lesson_id = p_lesson_id, last_seen_at = now() where user_id = p_user and slug = p_slug and version = p_version;
  select * into s from public.learn_learning_sessions where user_id = p_user and slug = p_slug and version = p_version and last_active_at > now() - interval '30 minutes' order by last_active_at desc limit 1;
  if found then
    update public.learn_learning_sessions set last_active_at = now(), touches = touches + 1,
      lessons_viewed = case when p_lesson_id = any (lessons_viewed) then lessons_viewed else array_append(lessons_viewed, p_lesson_id) end where id = s.id;
  else
    insert into public.learn_learning_sessions (user_id, slug, version, lessons_viewed) values (p_user, p_slug, p_version, array[p_lesson_id]);
  end if;
  return true;
end $$;
revoke all on function public.learn_touch(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.learn_touch(uuid,text,text,text) to service_role;
