-- ===== 0045_career_evidence_ledger =====
begin;
-- 0045_career_evidence_ledger: the ONE ledger of learner skill evidence, plus career goals. Additive.
--
-- Ownership: this table is the single source of learner skill state. Learn, Mastery, Passport and Career Intelligence
-- read it; none of them keeps a competing "skills" table. A learner's level for a skill is DERIVED from these rows by
-- src/domain/career/evidence.ts (never stored as a boolean).
--
-- Writes: clients cannot insert, update or delete. Server code (service role) records evidence through
-- public.record_learner_evidence, which enforces which authority may vouch for which kind. The only thing a learner can
-- write for themselves is a self-declaration, through public.declare_skill. Rows are append-only (no UPDATE).
--
-- Rollback: drop function public.declare_skill(text); drop function public.record_learner_evidence(uuid,text,text,text,text,text,text,numeric,jsonb);
--           drop table public.learner_evidence; drop table public.career_goals;

create table if not exists public.career_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role_id text not null check (role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_primary boolean not null default false,
  seniority text check (seniority in ('entry', 'junior', 'mid', 'senior')),
  geography text check (geography is null or char_length(geography) <= 80),
  horizon_months integer check (horizon_months is null or horizon_months between 1 and 120),
  work_style text check (work_style is null or char_length(work_style) <= 200),
  constraints text check (constraints is null or char_length(constraints) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz
);
create unique index if not exists career_goals_one_primary_per_user on public.career_goals (user_id) where is_primary and archived_at is null;
create unique index if not exists career_goals_one_active_per_role on public.career_goals (user_id, role_id) where archived_at is null;

alter table public.career_goals enable row level security;
drop policy if exists career_goals_own_select on public.career_goals;
create policy career_goals_own_select on public.career_goals for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists career_goals_own_insert on public.career_goals;
create policy career_goals_own_insert on public.career_goals for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists career_goals_own_update on public.career_goals;
create policy career_goals_own_update on public.career_goals for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table if not exists public.learner_evidence (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  skill text not null check (skill ~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'),
  kind text not null check (kind in ('self_declared', 'lesson_completed', 'exercise_completed', 'assessment_passed', 'project_accepted', 'simulation_passed', 'external_validated')),
  authority text not null check (authority in ('learner', 'system', 'rubric', 'reviewer', 'external')),
  source_ref text check (source_ref is null or char_length(source_ref) <= 200),
  course_slug text,
  course_version text,
  score numeric check (score is null or (score >= 0 and score <= 1)),
  metadata jsonb not null default '{}'::jsonb,
  at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint learner_evidence_authority_for_kind check (
    (kind = 'self_declared' and authority = 'learner') or
    (kind in ('lesson_completed', 'exercise_completed', 'assessment_passed') and authority = 'system') or
    (kind in ('project_accepted', 'simulation_passed') and authority in ('rubric', 'reviewer')) or
    (kind = 'external_validated' and authority in ('external', 'reviewer'))
  )
);
-- One record per (learner, skill, kind, source): a retried request cannot create duplicate evidence.
create unique index if not exists learner_evidence_idempotent on public.learner_evidence (user_id, skill, kind, coalesce(source_ref, ''));
create index if not exists learner_evidence_user_skill on public.learner_evidence (user_id, skill, at desc);

alter table public.learner_evidence enable row level security;
revoke all on public.learner_evidence from public, anon, authenticated;
grant select on public.learner_evidence to authenticated;
grant select, insert on public.learner_evidence to service_role;
drop policy if exists learner_evidence_own_select on public.learner_evidence;
create policy learner_evidence_own_select on public.learner_evidence for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.learner_evidence_reject_update() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'learner evidence is append-only'; end $$;
drop trigger if exists learner_evidence_no_update on public.learner_evidence;
create trigger learner_evidence_no_update before update on public.learner_evidence for each row execute function public.learner_evidence_reject_update();

-- Server-side recorder. Idempotent; returns the row id, or null when the same evidence was already recorded.
create or replace function public.record_learner_evidence(
  p_user uuid, p_skill text, p_kind text, p_authority text, p_source_ref text default null,
  p_course_slug text default null, p_course_version text default null, p_score numeric default null, p_metadata jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid;
begin
  if p_kind = 'self_declared' then
    raise exception 'self declarations are recorded by the learner through declare_skill';
  end if;
  insert into public.learner_evidence (user_id, skill, kind, authority, source_ref, course_slug, course_version, score, metadata)
  values (p_user, p_skill, p_kind, p_authority, p_source_ref, p_course_slug, p_course_version, p_score, coalesce(p_metadata, '{}'::jsonb))
  on conflict (user_id, skill, kind, coalesce(source_ref, '')) do nothing
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.record_learner_evidence(uuid,text,text,text,text,text,text,numeric,jsonb) from public, anon, authenticated;
grant execute on function public.record_learner_evidence(uuid,text,text,text,text,text,text,numeric,jsonb) to service_role;

-- A learner may claim a skill. This can only ever establish the lowest level ("exposed").
create or replace function public.declare_skill(p_skill text) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  insert into public.learner_evidence (user_id, skill, kind, authority, source_ref)
  values (auth.uid(), p_skill, 'self_declared', 'learner', 'self')
  on conflict (user_id, skill, kind, coalesce(source_ref, '')) do nothing
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.declare_skill(text) from public, anon;
grant execute on function public.declare_skill(text) to authenticated;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000001', '0045_career_evidence_ledger') on conflict do nothing;
commit;

-- ===== 0046_career_snapshots =====
begin;
-- 0046_career_snapshots: compact, append-only history of a learner's career diagnosis for their primary goal (M14.7 feedback loop). Additive.
--
-- What it is: after evidence changes, src/lib/career/recompute.ts recomputes the deterministic diagnosis (src/domain/career/diagnosis.ts) and stores
-- a SMALL snapshot here: label, requirement coverage, counts, the next best action kind+skill, and the per-skill levels of the role's requirements.
-- That is enough to show "what changed since last time" and progress over time. It is a derived record, never a source of truth: the evidence
-- ledger (learner_evidence, 0045) stays the only place skill state lives, and every snapshot can be recomputed from it.
--
-- Writes: append-only. Only the server (service role) writes, through record_career_snapshot, which refuses a goal that is not the user's and
-- skips a write when the state is identical to the latest snapshot for that goal (so reading a page never spams history). No UPDATE ever.
-- Reads: a learner reads only their own rows (RLS).
--
-- Rollback: drop function public.record_career_snapshot(uuid,uuid,text,text,integer,integer,integer,integer,text,text,jsonb,text,text);
--           drop table public.career_snapshots;

create table if not exists public.career_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null references public.career_goals (id) on delete cascade,
  role_id text not null check (role_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  label text not null check (label in ('Ready', 'Building', 'Needs Evidence', 'Missing Skill')),
  coverage smallint not null check (coverage between 0 and 100),
  met_count smallint not null check (met_count >= 0),
  gap_count smallint not null check (gap_count >= 0),
  unknown_count smallint not null check (unknown_count >= 0),
  nba_kind text not null check (nba_kind in ('learn', 'continue', 'assess', 'build_proof', 'verify_claim', 'no_course', 'apply')),
  nba_skill text check (nba_skill is null or nba_skill ~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'),
  levels jsonb not null default '{}'::jsonb check (jsonb_typeof(levels) = 'object' and pg_column_size(levels) <= 8192),
  framework_version text not null check (char_length(framework_version) <= 40),
  state_hash text not null check (char_length(state_hash) between 16 and 128),
  computed_at timestamptz not null default now()
);
create index if not exists career_snapshots_user_time on public.career_snapshots (user_id, computed_at desc);
create index if not exists career_snapshots_goal_time on public.career_snapshots (goal_id, computed_at desc);

alter table public.career_snapshots enable row level security;
revoke all on public.career_snapshots from public, anon, authenticated;
grant select on public.career_snapshots to authenticated;
grant select, insert on public.career_snapshots to service_role;
drop policy if exists career_snapshots_own_select on public.career_snapshots;
create policy career_snapshots_own_select on public.career_snapshots for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.career_snapshots_reject_update() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'career snapshots are append-only'; end $$;
drop trigger if exists career_snapshots_no_update on public.career_snapshots;
create trigger career_snapshots_no_update before update on public.career_snapshots for each row execute function public.career_snapshots_reject_update();

-- Server-side recorder. Returns the new id, or null when the latest snapshot for this goal already has the same state.
create or replace function public.record_career_snapshot(
  p_user uuid, p_goal uuid, p_role text, p_label text, p_coverage integer, p_met integer, p_gap integer, p_unknown integer,
  p_nba_kind text, p_nba_skill text, p_levels jsonb, p_framework_version text, p_hash text
) returns uuid
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v_id uuid; v_last text;
begin
  if not exists (select 1 from public.career_goals g where g.id = p_goal and g.user_id = p_user) then
    raise exception 'goal does not belong to this user';
  end if;
  -- serialise concurrent recomputes for one learner so two writers cannot both append the same state
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 46));
  select s.state_hash into v_last from public.career_snapshots s where s.user_id = p_user and s.goal_id = p_goal order by s.computed_at desc, s.id desc limit 1;
  if v_last is not distinct from p_hash then return null; end if;
  insert into public.career_snapshots (user_id, goal_id, role_id, label, coverage, met_count, gap_count, unknown_count, nba_kind, nba_skill, levels, framework_version, state_hash)
  values (p_user, p_goal, p_role, p_label, p_coverage, p_met, p_gap, p_unknown, p_nba_kind, p_nba_skill, coalesce(p_levels, '{}'::jsonb), p_framework_version, p_hash)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.record_career_snapshot(uuid,uuid,text,text,integer,integer,integer,integer,text,text,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.record_career_snapshot(uuid,uuid,text,text,integer,integer,integer,integer,text,text,jsonb,text,text) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000002', '0046_career_snapshots') on conflict do nothing;
commit;

-- ===== 0047_career_goal_functions =====
begin;
-- 0047_career_goal_functions: atomic goal operations that keep "exactly one primary active goal" true. Additive.
--
-- career_goals (0045) already has RLS (own rows) and a partial unique index allowing at most one primary active goal per user.
-- Changing which goal is primary needs two statements (demote, then promote); these SECURITY INVOKER functions do both in one transaction
-- AS THE SIGNED-IN USER, so RLS still applies: a function can never touch another learner's goal. The API calls them with the user's session,
-- not the service role.
--
-- Rules enforced here:
--   * the first active goal a learner saves becomes their primary goal;
--   * saving a role that already has an active goal updates that goal (one active goal per role);
--   * making a goal primary demotes the previous primary in the same transaction;
--   * archiving the primary promotes the most recently updated remaining active goal (if any), so a learner with goals always has one primary;
--   * an archived goal is never primary.
--
-- Rollback: drop function public.save_career_goal(text,text,text,integer,text,text,boolean); drop function public.set_primary_career_goal(uuid);
--           drop function public.archive_career_goal(uuid); drop trigger career_goals_touch on public.career_goals;
--           drop function public.career_goals_touch(); alter table public.career_goals drop constraint career_goals_archived_not_primary;

-- Explicit table privileges (Supabase grants these by default; stating them keeps a fresh database honest). RLS still scopes every row to its owner.
-- No delete: goals are archived, never deleted, so history (snapshots) keeps its goal.
grant select, insert, update on public.career_goals to authenticated;

do $$ begin
  alter table public.career_goals add constraint career_goals_archived_not_primary check (not (is_primary and archived_at is not null)) not valid;
exception when duplicate_object then null; end $$;

create or replace function public.career_goals_touch() returns trigger language plpgsql set search_path = pg_catalog as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists career_goals_touch on public.career_goals;
create trigger career_goals_touch before update on public.career_goals for each row execute function public.career_goals_touch();

create or replace function public.save_career_goal(
  p_role text, p_seniority text default null, p_geography text default null, p_horizon integer default null,
  p_work_style text default null, p_constraints text default null, p_make_primary boolean default false
) returns uuid
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_has_primary boolean;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  select g.id into v_id from public.career_goals g where g.user_id = v_uid and g.role_id = p_role and g.archived_at is null;
  if v_id is null then
    insert into public.career_goals (user_id, role_id, is_primary, seniority, geography, horizon_months, work_style, constraints)
    values (v_uid, p_role, false, p_seniority, p_geography, p_horizon, p_work_style, p_constraints) returning id into v_id;
  else
    update public.career_goals set seniority = p_seniority, geography = p_geography, horizon_months = p_horizon, work_style = p_work_style, constraints = p_constraints where id = v_id;
  end if;
  select exists (select 1 from public.career_goals g where g.user_id = v_uid and g.archived_at is null and g.is_primary and g.id <> v_id) into v_has_primary;
  if p_make_primary or not v_has_primary then
    update public.career_goals set is_primary = false where user_id = v_uid and archived_at is null and is_primary and id <> v_id;
    update public.career_goals set is_primary = true where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.set_primary_career_goal(p_goal uuid) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  if not exists (select 1 from public.career_goals g where g.id = p_goal and g.user_id = v_uid and g.archived_at is null) then raise exception 'goal not found'; end if;
  update public.career_goals set is_primary = false where user_id = v_uid and archived_at is null and is_primary and id <> p_goal;
  update public.career_goals set is_primary = true where id = p_goal;
end $$;

create or replace function public.archive_career_goal(p_goal uuid) returns void
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare v_uid uuid := auth.uid(); v_was_primary boolean; v_next uuid;
begin
  if v_uid is null then raise exception 'sign in required'; end if;
  select g.is_primary into v_was_primary from public.career_goals g where g.id = p_goal and g.user_id = v_uid and g.archived_at is null;
  if v_was_primary is null then raise exception 'goal not found'; end if;
  update public.career_goals set is_primary = false, archived_at = now() where id = p_goal;
  if v_was_primary then
    select g.id into v_next from public.career_goals g where g.user_id = v_uid and g.archived_at is null order by g.updated_at desc, g.created_at desc limit 1;
    if v_next is not null then update public.career_goals set is_primary = true where id = v_next; end if;
  end if;
end $$;

revoke all on function public.save_career_goal(text,text,text,integer,text,text,boolean) from public, anon;
revoke all on function public.set_primary_career_goal(uuid) from public, anon;
revoke all on function public.archive_career_goal(uuid) from public, anon;
grant execute on function public.save_career_goal(text,text,text,integer,text,text,boolean) to authenticated;
grant execute on function public.set_primary_career_goal(uuid) to authenticated;
grant execute on function public.archive_career_goal(uuid) to authenticated;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000003', '0047_career_goal_functions') on conflict do nothing;
commit;

-- ===== 0050_learn_enrollment_progress =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000004', '0050_learn_enrollment_progress') on conflict do nothing;
commit;

-- ===== 0051_learn_sessions =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000005', '0051_learn_sessions') on conflict do nothing;
commit;

-- ===== 0052_learn_assessments =====
begin;
-- 0052_learn_assessments: server-scored course assessment attempts (M14.5, M14.6). Additive.
--
-- The answer key is NEVER stored in the database: it lives only in the versioned course file on the server. An attempt stores the
-- course version, the random seed that fixes the shuffled choice order, and the served item ids. Grading is done by the app server
-- (which holds the key) and written once through learn_grade_attempt. After that the attempt and its answers are immutable.
-- The database recomputes the score from the stored per-item correctness itself and compares it with the registered pass mark, so a
-- stray score column is never what decides a pass.
--
-- Rollback: drop function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb); drop function public.learn_start_attempt(uuid,text,text,text,text[],integer);
--           drop table public.learn_assessment_answers, public.learn_assessment_attempts;

create table if not exists public.learn_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  seed text not null check (char_length(seed) between 16 and 64),
  item_ids text[] not null check (cardinality(item_ids) > 0),
  status text not null default 'open' check (status in ('open', 'graded', 'expired')),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  correct integer check (correct is null or correct >= 0),
  total integer check (total is null or total > 0),
  score numeric(5,4) check (score is null or (score >= 0 and score <= 1)),
  passed boolean,
  skill_scores jsonb,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  constraint learn_attempt_graded_complete check (
    (status = 'graded') = (submitted_at is not null and correct is not null and total is not null and score is not null and passed is not null)
  )
);
create index if not exists learn_assessment_attempts_user on public.learn_assessment_attempts (user_id, slug, version, started_at desc);
create index if not exists learn_assessment_attempts_course on public.learn_assessment_attempts (slug, version);

create table if not exists public.learn_assessment_answers (
  attempt_id uuid not null references public.learn_assessment_attempts (id) on delete cascade,
  item_id text not null,
  skill text not null check (skill ~ '^[a-z]+\.[a-z0-9]+(-[a-z0-9]+)*$'),
  choice smallint check (choice is null or choice between 0 and 3),
  correct boolean not null,
  primary key (attempt_id, item_id)
);

alter table public.learn_assessment_attempts enable row level security;
alter table public.learn_assessment_answers enable row level security;
revoke all on public.learn_assessment_attempts, public.learn_assessment_answers from public, anon, authenticated;
grant select on public.learn_assessment_attempts, public.learn_assessment_answers to authenticated, service_role;
drop policy if exists learn_assessment_attempts_own_select on public.learn_assessment_attempts;
create policy learn_assessment_attempts_own_select on public.learn_assessment_attempts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists learn_assessment_answers_own_select on public.learn_assessment_answers;
create policy learn_assessment_answers_own_select on public.learn_assessment_answers for select to authenticated
  using (exists (select 1 from public.learn_assessment_attempts a where a.id = attempt_id and a.user_id = (select auth.uid())));

-- A graded or expired attempt cannot change. Answers cannot change at all, and can only be inserted while the attempt is open.
create or replace function public.learn_attempt_immutable() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if old.status in ('graded', 'expired') then raise exception 'a % assessment attempt is immutable', old.status; end if;
  if new.user_id <> old.user_id or new.slug <> old.slug or new.version <> old.version or new.seed <> old.seed or new.item_ids <> old.item_ids then raise exception 'attempt identity is immutable'; end if;
  return new;
end $$;
drop trigger if exists learn_attempt_no_update on public.learn_assessment_attempts;
create trigger learn_attempt_no_update before update on public.learn_assessment_attempts for each row execute function public.learn_attempt_immutable();

create or replace function public.learn_answer_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if tg_op = 'UPDATE' then raise exception 'assessment answers are immutable'; end if;
  if (select status from public.learn_assessment_attempts where id = new.attempt_id) <> 'open' then raise exception 'answers can only be added to an open attempt'; end if;
  return new;
end $$;
drop trigger if exists learn_answer_insert_guard on public.learn_assessment_answers;
create trigger learn_answer_insert_guard before insert or update on public.learn_assessment_answers for each row execute function public.learn_answer_guard();

-- Starts an attempt, or returns the learner's open one (so a refresh never burns an attempt). Open attempts older than 6 hours expire.
-- At most p_max_per_day attempts may be started in any 24 hours per course version.
create or replace function public.learn_start_attempt(p_user uuid, p_slug text, p_version text, p_seed text, p_item_ids text[], p_max_per_day integer)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; a public.learn_assessment_attempts; n integer;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  if cardinality(p_item_ids) <> v.item_count then raise exception 'attempt must serve all % assessment items', v.item_count; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user::text || ':assessment:' || p_slug, 0));
  update public.learn_assessment_attempts set status = 'expired' where user_id = p_user and slug = p_slug and version = p_version and status = 'open' and started_at < now() - interval '6 hours';
  select * into a from public.learn_assessment_attempts where user_id = p_user and slug = p_slug and version = p_version and status = 'open' order by started_at desc limit 1;
  if found then
    return jsonb_build_object('attempt_id', a.id, 'seed', a.seed, 'item_ids', to_jsonb(a.item_ids), 'started_at', a.started_at, 'reused', true);
  end if;
  select count(*) into n from public.learn_assessment_attempts where user_id = p_user and slug = p_slug and version = p_version and started_at > now() - interval '24 hours';
  if n >= p_max_per_day then raise exception 'rate_limited: assessment attempt limit reached, try again later'; end if;
  perform public.learn_enroll(p_user, p_slug, p_version);
  insert into public.learn_assessment_attempts (user_id, slug, version, seed, item_ids) values (p_user, p_slug, p_version, p_seed, p_item_ids) returning * into a;
  return jsonb_build_object('attempt_id', a.id, 'seed', a.seed, 'item_ids', to_jsonb(a.item_ids), 'started_at', a.started_at, 'reused', false);
end $$;
revoke all on function public.learn_start_attempt(uuid,text,text,text,text[],integer) from public, anon, authenticated;
grant execute on function public.learn_start_attempt(uuid,text,text,text,text[],integer) to service_role;

-- Writes the graded result once. p_answers: [{item_id, skill, choice (shown index or null), correct}] for EVERY served item.
create or replace function public.learn_grade_attempt(p_user uuid, p_attempt uuid, p_answers jsonb, p_skill_scores jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare a public.learn_assessment_attempts; v public.learn_course_versions; el jsonb; n_correct integer; n_total integer; s numeric; ok boolean; ids text[];
begin
  select * into a from public.learn_assessment_attempts where id = p_attempt and user_id = p_user for update;
  if not found then raise exception 'attempt not found'; end if;
  if a.status <> 'open' then raise exception 'already_graded: this attempt is no longer open'; end if;
  select * into v from public.learn_course_versions where slug = a.slug and version = a.version;
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> cardinality(a.item_ids) then raise exception 'answers must cover every served item'; end if;
  select array_agg(e ->> 'item_id') into ids from jsonb_array_elements(p_answers) e;
  if (select count(distinct x) from unnest(ids) x) <> cardinality(a.item_ids) or exists (select 1 from unnest(ids) x where x is null or not (x = any (a.item_ids))) then raise exception 'answers do not match the served items'; end if;
  for el in select * from jsonb_array_elements(p_answers) loop
    insert into public.learn_assessment_answers (attempt_id, item_id, skill, choice, correct)
    values (a.id, el ->> 'item_id', el ->> 'skill', nullif(el ->> 'choice', '')::smallint, (el ->> 'correct')::boolean);
  end loop;
  select count(*) filter (where correct), count(*) into n_correct, n_total from public.learn_assessment_answers where attempt_id = a.id;
  s := round(n_correct::numeric / n_total, 4);
  ok := (n_correct::numeric / n_total) >= v.pass_mark;
  update public.learn_assessment_attempts set status = 'graded', submitted_at = now(), correct = n_correct, total = n_total, score = s, passed = ok, skill_scores = coalesce(p_skill_scores, '[]'::jsonb) where id = a.id;
  return jsonb_build_object('attempt_id', a.id, 'correct', n_correct, 'total', n_total, 'score', s, 'passed', ok, 'pass_mark', v.pass_mark);
end $$;
revoke all on function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.learn_grade_attempt(uuid,uuid,jsonb,jsonb) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000006', '0052_learn_assessments') on conflict do nothing;
commit;

-- ===== 0053_learn_completion_certificates =====
begin;
-- 0053_learn_completion_certificates: course completion, truthful certificates, audited revocation (M14.6). Additive.
--
-- Completion is recomputed HERE from the stored tables (every lesson of the registered version passed, a graded assessment attempt
-- whose per-item correctness reaches the registered pass mark, and an accepted project when the version requires one). Application
-- code cannot forge a completion or a certificate: clients have no write access at all, and the issuing function re-verifies.
-- A certificate is bound to (user, course slug, course VERSION). Completing 1.0.0 never yields a certificate for 1.1.0.
--
-- Project acceptance is owned by the Mastery workstream. This database cannot see its tables yet, so the app passes the answer it read
-- through src/lib/learn/project-status.ts; the function records it on the completion row and requires it only when project_required.
--
-- Public verification (/verify/<id>) uses learn_lookup_certificate, which reveals the learner's name only when name_public is true.
--
-- Rollback: drop function public.learn_lookup_certificate(text); drop function public.learn_revoke_certificate(text,text,text);
--           drop function public.learn_set_certificate_consent(uuid,text,boolean); drop function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean);
--           drop function public.learn_complete_course(uuid,text,text,boolean); drop function public.learn_verify_completion(uuid,text,text,boolean);
--           drop function public.learn_mint_certificate_id(); drop table public.learn_certificate_revocations, public.learn_course_certificates, public.learn_course_completions;

-- Mints PVD-XXXX-XXXX-XXXX: 12 characters of a 32 symbol alphabet = 60 random bits from the database CSPRNG (gen_random_uuid).
-- Bytes 6 and 8 of a v4 uuid hold fixed version and variant bits, so they are skipped. Masking a byte with 31 is unbiased.
create or replace function public.learn_mint_certificate_id() returns text
language plpgsql volatile set search_path = pg_catalog, public as $$
declare alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; b bytea; idx integer[] := array[0,1,2,3,4,5,9,10,11,12,13,14]; out text := ''; i integer;
begin
  b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  for i in 1..12 loop
    out := out || substr(alphabet, (get_byte(b, idx[i]) & 31) + 1, 1);
    if i in (4, 8) then out := out || '-'; end if;
  end loop;
  return 'PVD-' || out;
end $$;
revoke all on function public.learn_mint_certificate_id() from public, anon, authenticated;
grant execute on function public.learn_mint_certificate_id() to service_role;

create table if not exists public.learn_course_completions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  completed_at timestamptz not null default now(),
  assessment_attempt_id uuid not null references public.learn_assessment_attempts (id),
  assessment_score numeric(5,4) not null check (assessment_score between 0 and 1),
  project_accepted boolean not null default false,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  unique (user_id, slug, version)
);
create index if not exists learn_course_completions_attempt on public.learn_course_completions (assessment_attempt_id);
create index if not exists learn_course_completions_course on public.learn_course_completions (slug, version);

create table if not exists public.learn_course_certificates (
  id uuid primary key default gen_random_uuid(),
  certificate_id text not null unique check (certificate_id ~ '^PVD-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null,
  version text not null,
  completion_id uuid not null unique references public.learn_course_completions (id) on delete cascade,
  learner_name text not null check (char_length(btrim(learner_name)) between 2 and 80),
  name_public boolean not null default false,
  course_title text not null,
  skills jsonb not null default '[]'::jsonb,
  completed_at timestamptz not null,
  issued_at timestamptz not null default now(),
  status text not null default 'valid' check (status in ('valid', 'revoked')),
  revoked_at timestamptz,
  foreign key (slug, version) references public.learn_course_versions (slug, version),
  unique (user_id, slug, version),
  constraint learn_cert_revoked_has_time check ((status = 'revoked') = (revoked_at is not null))
);
create index if not exists learn_course_certificates_course on public.learn_course_certificates (slug, version);

create table if not exists public.learn_certificate_revocations (
  id uuid primary key default gen_random_uuid(),
  certificate_uuid uuid not null references public.learn_course_certificates (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 1000),
  actor text not null check (char_length(btrim(actor)) between 3 and 200),
  revoked_at timestamptz not null default now()
);
create index if not exists learn_certificate_revocations_cert on public.learn_certificate_revocations (certificate_uuid);

alter table public.learn_course_completions enable row level security;
alter table public.learn_course_certificates enable row level security;
alter table public.learn_certificate_revocations enable row level security;
revoke all on public.learn_course_completions, public.learn_course_certificates, public.learn_certificate_revocations from public, anon, authenticated;
grant select on public.learn_course_completions, public.learn_course_certificates to authenticated, service_role;
grant select on public.learn_certificate_revocations to service_role;
drop policy if exists learn_course_completions_own_select on public.learn_course_completions;
create policy learn_course_completions_own_select on public.learn_course_completions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists learn_course_certificates_own_select on public.learn_course_certificates;
create policy learn_course_certificates_own_select on public.learn_course_certificates for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.learn_revocation_append_only() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'certificate revocations are an append-only audit record'; end $$;
drop trigger if exists learn_revocation_no_update on public.learn_certificate_revocations;
create trigger learn_revocation_no_update before update on public.learn_certificate_revocations for each row execute function public.learn_revocation_append_only();

-- Only consent and the valid -> revoked transition may change on a certificate, and revocation needs an audit row.
create or replace function public.learn_cert_guard() returns trigger language plpgsql set search_path = pg_catalog, public as $$
begin
  if new.certificate_id <> old.certificate_id or new.user_id <> old.user_id or new.slug <> old.slug or new.version <> old.version or new.completion_id <> old.completion_id
     or new.learner_name <> old.learner_name or new.course_title <> old.course_title or new.skills <> old.skills or new.issued_at <> old.issued_at or new.completed_at <> old.completed_at then
    raise exception 'a certificate cannot be edited; revoke it and issue a new one';
  end if;
  if old.status = 'revoked' and new.status <> 'revoked' then raise exception 'a revoked certificate cannot be reinstated'; end if;
  if old.status = 'valid' and new.status = 'revoked' and not exists (select 1 from public.learn_certificate_revocations r where r.certificate_uuid = old.id) then raise exception 'revocation requires an audited reason'; end if;
  return new;
end $$;
drop trigger if exists learn_cert_no_edit on public.learn_course_certificates;
create trigger learn_cert_no_edit before update on public.learn_course_certificates for each row execute function public.learn_cert_guard();

-- Recomputes every completion requirement from the tables. Returns jsonb with complete, per-requirement booleans and the best attempt.
create or replace function public.learn_verify_completion(p_user uuid, p_slug text, p_version text, p_project_accepted boolean default false) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; lessons_ok boolean; best_id uuid; best_score numeric; assess_ok boolean; project_ok boolean;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then return jsonb_build_object('complete', false, 'known_version', false); end if;
  select not exists (
    select 1 from unnest(v.lesson_ids) lid
    where not exists (select 1 from public.learn_lesson_progress lp where lp.user_id = p_user and lp.slug = p_slug and lp.version = p_version and lp.lesson_id = lid and lp.passed and lp.best_score >= public.learn_lesson_threshold())
  ) into lessons_ok;
  select x.id, x.s into best_id, best_score from (
    select a.id, (count(*) filter (where an.correct))::numeric / count(*) as s, a.submitted_at
    from public.learn_assessment_attempts a join public.learn_assessment_answers an on an.attempt_id = a.id
    where a.user_id = p_user and a.slug = p_slug and a.version = p_version and a.status = 'graded'
    group by a.id, a.item_ids, a.submitted_at
    having count(*) = cardinality(a.item_ids) and count(*) = v.item_count
  ) x order by x.s desc, x.submitted_at asc limit 1;
  assess_ok := best_id is not null and best_score >= v.pass_mark;
  project_ok := (not v.project_required) or coalesce(p_project_accepted, false);
  return jsonb_build_object('complete', lessons_ok and assess_ok and project_ok, 'known_version', true, 'lessons_ok', lessons_ok, 'assessment_ok', assess_ok, 'project_ok', project_ok,
    'best_attempt_id', best_id, 'best_score', round(best_score, 4), 'project_required', v.project_required);
end $$;
revoke all on function public.learn_verify_completion(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_verify_completion(uuid,text,text,boolean) to service_role;

-- Records completion when (and only when) learn_verify_completion says every requirement holds. Idempotent. Returns the verification.
create or replace function public.learn_complete_course(p_user uuid, p_slug text, p_version text, p_project_accepted boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare st jsonb; cid uuid;
begin
  st := public.learn_verify_completion(p_user, p_slug, p_version, p_project_accepted);
  if (st ->> 'complete')::boolean is not true then return st; end if;
  insert into public.learn_course_completions (user_id, slug, version, assessment_attempt_id, assessment_score, project_accepted)
  values (p_user, p_slug, p_version, (st ->> 'best_attempt_id')::uuid, (st ->> 'best_score')::numeric, coalesce(p_project_accepted, false))
  on conflict (user_id, slug, version) do nothing returning id into cid;
  if cid is null then select id into cid from public.learn_course_completions where user_id = p_user and slug = p_slug and version = p_version; end if;
  return st || jsonb_build_object('completion_id', cid);
end $$;
revoke all on function public.learn_complete_course(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_complete_course(uuid,text,text,boolean) to service_role;

-- Issues the certificate for (user, slug, version). Re-verifies completion itself, raises when it does not hold, and is idempotent:
-- a second call returns the existing certificate. p_skills: [{skill, basis: assessed|covered}], every skill must belong to the version.
create or replace function public.learn_issue_certificate(p_user uuid, p_slug text, p_version text, p_name text, p_name_public boolean, p_skills jsonb, p_project_accepted boolean default false) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public as $$
declare v public.learn_course_versions; c public.learn_course_certificates; comp jsonb; cid uuid; new_id text; tries integer := 0; el jsonb;
begin
  select * into v from public.learn_course_versions where slug = p_slug and version = p_version;
  if not found then raise exception 'unknown course version %@%', p_slug, p_version; end if;
  select * into c from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version;
  if found then return jsonb_build_object('certificate_id', c.certificate_id, 'created', false, 'status', c.status); end if;
  comp := public.learn_complete_course(p_user, p_slug, p_version, p_project_accepted);
  if (comp ->> 'complete')::boolean is not true then raise exception 'not_complete: the completion requirements are not satisfied'; end if;
  cid := (comp ->> 'completion_id')::uuid;
  if p_name is null or char_length(btrim(p_name)) < 2 or char_length(btrim(p_name)) > 80 then raise exception 'a learner name of 2 to 80 characters is required'; end if;
  if p_skills is null or jsonb_typeof(p_skills) <> 'array' then raise exception 'skills must be an array'; end if;
  for el in select * from jsonb_array_elements(p_skills) loop
    if not ((el ->> 'skill') = any (v.skills)) or (el ->> 'basis') not in ('assessed', 'covered') then raise exception 'certificate skills must belong to the course version'; end if;
  end loop;
  loop
    tries := tries + 1;
    new_id := public.learn_mint_certificate_id();
    begin
      insert into public.learn_course_certificates (certificate_id, user_id, slug, version, completion_id, learner_name, name_public, course_title, skills, completed_at)
      values (new_id, p_user, p_slug, p_version, cid, btrim(p_name), coalesce(p_name_public, false), v.title, p_skills, (select completed_at from public.learn_course_completions where id = cid));
      exit;
    exception when unique_violation then
      if exists (select 1 from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version) then
        select * into c from public.learn_course_certificates where user_id = p_user and slug = p_slug and version = p_version;
        return jsonb_build_object('certificate_id', c.certificate_id, 'created', false, 'status', c.status);
      end if;
      if tries >= 5 then raise; end if;
    end;
  end loop;
  return jsonb_build_object('certificate_id', new_id, 'created', true, 'status', 'valid');
end $$;
revoke all on function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.learn_issue_certificate(uuid,text,text,text,boolean,jsonb,boolean) to service_role;

-- The learner's consent to show their name on the public verification page.
create or replace function public.learn_set_certificate_consent(p_user uuid, p_certificate_id text, p_name_public boolean) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.learn_course_certificates set name_public = coalesce(p_name_public, false) where certificate_id = p_certificate_id and user_id = p_user;
  return found;
end $$;
revoke all on function public.learn_set_certificate_consent(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.learn_set_certificate_consent(uuid,text,boolean) to service_role;

-- Revocation always leaves an audit row with a reason and the acting account.
create or replace function public.learn_revoke_certificate(p_certificate_id text, p_reason text, p_actor text) returns boolean
language plpgsql security definer set search_path = pg_catalog, public as $$
declare c public.learn_course_certificates;
begin
  select * into c from public.learn_course_certificates where certificate_id = p_certificate_id for update;
  if not found then raise exception 'certificate not found'; end if;
  if c.status = 'revoked' then raise exception 'already_revoked: this certificate is already revoked'; end if;
  insert into public.learn_certificate_revocations (certificate_uuid, reason, actor) values (c.id, p_reason, p_actor);
  update public.learn_course_certificates set status = 'revoked', revoked_at = now() where id = c.id;
  return true;
end $$;
revoke all on function public.learn_revoke_certificate(text,text,text) from public, anon, authenticated;
grant execute on function public.learn_revoke_certificate(text,text,text) to service_role;

-- What the public verification page may see. The name is returned only with consent; the revocation reason is never returned.
create or replace function public.learn_lookup_certificate(p_certificate_id text)
returns table (certificate_id text, status text, course_title text, course_slug text, course_version text, completed_at timestamptz, issued_at timestamptz, revoked_at timestamptz, learner_name text, name_public boolean, skills jsonb)
language sql stable security definer set search_path = pg_catalog, public as $$
  select c.certificate_id, c.status, c.course_title, c.slug, c.version, c.completed_at, c.issued_at, c.revoked_at, case when c.name_public then c.learner_name end, c.name_public, c.skills
  from public.learn_course_certificates c where c.certificate_id = p_certificate_id
$$;
revoke all on function public.learn_lookup_certificate(text) from public, anon, authenticated;
grant execute on function public.learn_lookup_certificate(text) to service_role;

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000007', '0053_learn_completion_certificates') on conflict do nothing;
commit;

-- ===== 0054_learn_accepted_projects_seam =====
begin;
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

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000008', '0054_learn_accepted_projects_seam') on conflict do nothing;
commit;

-- ===== 0055_mastery_assessment_attempts =====
begin;
-- 0055_mastery_assessment_attempts: server-scored assessment attempts. Additive.
--
-- A learner never writes here. The server scores the answers with src/domain/mastery/scorer.ts (deterministic) and
-- inserts the attempt with the service role. Attempts are immutable. Passing records `assessment_passed` evidence in
-- the 0045 ledger through record_learner_evidence; this table is the audit trail of the attempt, not a skills table.
--
-- Rollback: drop table public.mastery_assessment_attempts;

create table if not exists public.mastery_assessment_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  assessment_id text not null check (assessment_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  assessment_version text not null check (assessment_version ~ '^\d+\.\d+\.\d+$'),
  answers jsonb not null check (octet_length(answers::text) <= 60000),
  results jsonb not null,
  score numeric not null check (score >= 0 and score <= 1),
  threshold numeric not null check (threshold > 0 and threshold <= 1),
  passed boolean not null,
  created_at timestamptz not null default now(),
  -- the stored verdict must agree with the stored numbers
  constraint mastery_attempt_verdict_consistent check (passed = (score + 0.000000001 >= threshold))
);
create index if not exists mastery_attempts_user on public.mastery_assessment_attempts (user_id, assessment_id, created_at desc);

alter table public.mastery_assessment_attempts enable row level security;
revoke all on public.mastery_assessment_attempts from public, anon, authenticated;
grant select on public.mastery_assessment_attempts to authenticated;
grant select, insert on public.mastery_assessment_attempts to service_role;
drop policy if exists mastery_attempts_own_select on public.mastery_assessment_attempts;
create policy mastery_attempts_own_select on public.mastery_assessment_attempts for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.mastery_reject_update() returns trigger language plpgsql set search_path = pg_catalog as $$
begin raise exception 'mastery records are append-only'; end $$;
drop trigger if exists mastery_attempts_no_update on public.mastery_assessment_attempts;
create trigger mastery_attempts_no_update before update on public.mastery_assessment_attempts for each row execute function public.mastery_reject_update();

insert into supabase_migrations.schema_migrations (version, name) values ('20261027000009', '0055_mastery_assessment_attempts') on conflict do nothing;
commit;

