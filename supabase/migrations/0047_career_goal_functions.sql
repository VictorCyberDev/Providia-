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
