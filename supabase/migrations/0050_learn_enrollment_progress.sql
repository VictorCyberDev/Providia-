-- 0050_learn_enrollment_progress: course version snapshots, enrollment and server-authoritative lesson progress (M14.1, M14.5). Additive.
--
-- Model: a course is versioned content (content/courses/<slug>.json). Completion always refers to the (slug, version) the learner
-- worked on. learn_course_versions is an immutable snapshot of what a version REQUIRES (lesson ids, pass mark, skills), registered by
-- the server the first time a version is used, so the database can re-verify completion on its own without trusting application code.
--
-- Writes: clients cannot insert, update or delete anything here. The app server (service role) writes only through the security
-- definer functions below. A lesson becomes "passed" only when the server scored the learner's submitted checkpoint answers at or
-- above learn_lesson_threshold(); there is no function that accepts a bare "completed" flag. Learners read their own rows.
--
-- Rollback: drop function public.learn_record_checkpoint(uuid,text,text,text,integer,integer,jsonb); drop function public.learn_enroll(uuid,text,text);
--           drop function public.learn_rate_ok(uuid,text,integer,integer); drop function public.learn_register_course_version(text,text,text,text,text[],text[],numeric,boolean,integer);
--           drop function public.learn_lesson_threshold(); drop table public.learn_rate_events, public.learn_lesson_progress, public.learn_enrollments, public.learn_course_versions;

create or replace function public.learn_lesson_threshold() returns numeric language sql immutable set search_path = pg_catalog as $$ select 0.6::numeric $$;
revoke all on function public.learn_lesson_threshold() from public, anon, authenticated;
grant execute on function public.learn_lesson_threshold() to service_role;

create table if not exists public.learn_course_versions (
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  content_hash text not null check (char_length(content_hash) between 16 and 128),
  title text not null check (char_length(title) between 3 and 300),
  lesson_ids text[] not null check (cardinality(lesson_ids) > 0),
  skills text[] not null,
  pass_mark numeric(4,3) not null check (pass_mark between 0.6 and 0.95),
  project_required boolean not null,
  item_count integer not null check (item_count >= 1),
  registered_at timestamptz not null default now(),
  primary key (slug, version)
);
alter table public.learn_course_versions enable row level security;
revoke all on public.learn_course_versions from public, anon, authenticated;
grant select on public.learn_course_versions to service_role;

create or replace function public.learn_course_versions_immutable() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'a registered course version is immutable; publish a new version instead'; end $$;
drop trigger if exists learn_course_versions_no_update on public.learn_course_versions;
create trigger learn_course_versions_no_update before update on public.learn_course_versions for each row execute function public.learn_course_versions_immutable();

-- Registers a version snapshot once. Returns true when the stored snapshot matches the hash passed in (always true on first
-- registration), false when the same version already exists with DIFFERENT content (content changed without a version bump).
create or replace function public.learn_register_course_version(
  p_slug text, p_version text, p_hash text, p_title text, p_lesson_ids text[], p_skills text[], p_pass_mark numeric, p_project_required boolean, p_item_count integer
) returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_hash text;
begin
  insert into public.learn_course_versions (slug, version, content_hash, title, lesson_ids, skills, pass_mark, project_required, item_count)
  values (p_slug, p_version, p_hash, p_title, p_lesson_ids, p_skills, p_pass_mark, p_project_required, p_item_count)
  on conflict (slug, version) do nothing;
  select content_hash into v_hash from public.learn_course_versions where slug = p_slug and version = p_version;
  return v_hash = p_hash;
end $$;
revoke all on function public.learn_register_course_version(text,text,text,text,text[],text[],numeric,boolean,integer) from public, anon, authenticated;
grant execute on function public.learn_register_course_version(text,text,text,text,text[],text[],numeric,boolean,integer) to service_role;

create table if not exists public.learn_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  enrolled_at timestamptz not null default now(),
  last_lesson_id text,
  last_seen_at timestamptz,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  unique (user_id, slug, version)
);
create index if not exists learn_enrollments_course on public.learn_enrollments (slug, version);

create table if not exists public.learn_lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  lesson_id text not null,
  attempts integer not null default 0 check (attempts >= 0),
  best_score numeric(5,4) check (best_score is null or (best_score >= 0 and best_score <= 1)),
  passed boolean not null default false,
  first_passed_at timestamptz,
  last_attempt_at timestamptz,
  last_answers jsonb not null default '[]'::jsonb,
  primary key (user_id, slug, version, lesson_id),
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  constraint learn_lesson_passed_needs_score check (not passed or (best_score is not null and best_score >= 0.6 and first_passed_at is not null))
);
create index if not exists learn_lesson_progress_course on public.learn_lesson_progress (slug, version);

create table if not exists public.learn_rate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  bucket text not null,
  at timestamptz not null default now()
);
create index if not exists learn_rate_events_lookup on public.learn_rate_events (user_id, bucket, at desc);

alter table public.learn_enrollments enable row level security;
alter table public.learn_lesson_progress enable row level security;
alter table public.learn_rate_events enable row level security;
revoke all on public.learn_enrollments, public.learn_lesson_progress, public.learn_rate_events from public, anon, authenticated;
grant select on public.learn_enrollments, public.learn_lesson_progress to authenticated;
grant select on public.learn_enrollments, public.learn_lesson_progress to service_role;
drop policy if exists learn_enrollments_own_select on public.learn_enrollments;
create policy learn_enrollments_own_select on public.learn_enrollments for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists learn_lesson_progress_own_select on public.learn_lesson_progress;
create policy learn_lesson_progress_own_select on public.learn_lesson_progress for select to authenticated using (user_id = (select auth.uid()));

-- Sliding-window rate limiter. Returns true and records the event when the learner is under the limit, false otherwise.
create or replace function public.learn_rate_ok(p_user uuid, p_bucket text, p_max integer, p_window_seconds integer) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':' || p_bucket, 0));
  delete from public.learn_rate_events where user_id = p_user and bucket = p_bucket and at < now() - interval '1 day';
  select count(*) into n from public.learn_rate_events where user_id = p_user and bucket = p_bucket and at > now() - make_interval(secs => p_window_seconds);
  if n >= p_max then return false; end if;
  insert into public.learn_rate_events (user_id, bucket) values (p_user, p_bucket);
  return true;
end $$;
revoke all on function public.learn_rate_ok(uuid,text,integer,integer) from public, anon, authenticated;
grant execute on function public.learn_rate_ok(uuid,text,integer,integer) to service_role;

create or replace function public.learn_enroll(p_user uuid, p_slug text, p_version text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.learn_course_versions where slug = p_slug and version = p_version) then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  insert into public.learn_enrollments (user_id, slug, version) values (p_user, p_slug, p_version)
  on conflict (user_id, slug, version) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.learn_enrollments where user_id = p_user and slug = p_slug and version = p_version; end if;
  return v_id;
end $$;
revoke all on function public.learn_enroll(uuid,text,text) from public, anon, authenticated;
grant execute on function public.learn_enroll(uuid,text,text) to service_role;

-- Records one scored checkpoint submission. The caller passes counts the SERVER computed from the answer key; the learner never
-- supplies them. A lesson is passed when correct/total >= learn_lesson_threshold(), and stays passed (best score is kept).
create or replace function public.learn_record_checkpoint(p_user uuid, p_slug text, p_version text, p_lesson_id text, p_correct integer, p_total integer, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; s numeric; now_passed boolean; r public.learn_lesson_progress; n_passed integer;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  if not (p_lesson_id = any (v.lesson_ids)) then raise exception 'lesson % is not part of %@%', p_lesson_id, p_slug, p_version; end if;
  if p_total is null or p_total < 1 or p_total > 50 or p_correct is null or p_correct < 0 or p_correct > p_total then raise exception 'invalid checkpoint counts'; end if;
  if not public.learn_rate_ok(p_user, 'checkpoint', 40, 600) then raise exception 'rate_limited: too many checkpoint submissions, try again in a few minutes'; end if;
  perform public.learn_enroll(p_user, p_slug, p_version);
  s := round(p_correct::numeric / p_total, 4);
  now_passed := s >= public.learn_lesson_threshold();
  insert into public.learn_lesson_progress as lp (user_id, slug, version, lesson_id, attempts, best_score, passed, first_passed_at, last_attempt_at, last_answers)
  values (p_user, p_slug, p_version, p_lesson_id, 1, s, now_passed, case when now_passed then now() end, now(), coalesce(p_answers, '[]'::jsonb))
  on conflict (user_id, slug, version, lesson_id) do update set
    attempts = lp.attempts + 1,
    best_score = greatest(lp.best_score, excluded.best_score),
    passed = lp.passed or excluded.passed,
    first_passed_at = coalesce(lp.first_passed_at, excluded.first_passed_at),
    last_attempt_at = now(),
    last_answers = excluded.last_answers
  returning * into r;
  update public.learn_enrollments set last_lesson_id = p_lesson_id, last_seen_at = now() where user_id = p_user and slug = p_slug and version = p_version;
  select count(*) into n_passed from public.learn_lesson_progress where user_id = p_user and slug = p_slug and version = p_version and passed and lesson_id = any (v.lesson_ids);
  return jsonb_build_object('passed', r.passed, 'this_attempt_passed', now_passed, 'best_score', r.best_score, 'attempts', r.attempts, 'lessons_passed', n_passed, 'lessons_total', cardinality(v.lesson_ids));
end $$;
revoke all on function public.learn_record_checkpoint(uuid,text,text,text,integer,integer,jsonb) from public, anon, authenticated;
grant execute on function public.learn_record_checkpoint(uuid,text,text,text,integer,integer,jsonb) to service_role;
