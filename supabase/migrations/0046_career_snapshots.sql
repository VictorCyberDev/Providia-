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
