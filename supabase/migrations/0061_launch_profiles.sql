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
