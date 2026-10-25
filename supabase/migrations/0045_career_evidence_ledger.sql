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
