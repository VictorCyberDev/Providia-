-- Mirror of the production pieces 0017 touches (read from the live database on 2026-10-08), applied after
-- 0016_base_mirror.sql + migrations/0016_paystack.sql on a throwaway database.
create schema if not exists private;
create table private.settings (key text primary key, value jsonb not null);
insert into private.settings values ('referral_goal', '200'::jsonb), ('referral_reward_months', '12'::jsonb);
-- 0001's check constraint (the cause of the broken trial).
alter table public.profiles add constraint profiles_plus_source_check check (plus_source in ('paid', 'referral', 'admin'));
create table public.referrals (
  id bigint generated always as identity primary key,
  referrer_id uuid not null references public.profiles (id) on delete cascade,
  referred_id uuid not null unique references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz);
create or replace function public.confirm_referral(p_referred uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_referrer uuid; v_count int;
  v_goal int := (select (value)::int from private.settings where key = 'referral_goal');
  v_months int := (select (value)::int from private.settings where key = 'referral_reward_months');
begin
  update referrals set status = 'confirmed', confirmed_at = now() where referred_id = p_referred and status = 'pending' returning referrer_id into v_referrer;
  if v_referrer is null then return; end if;
  select count(*) into v_count from referrals where referrer_id = v_referrer and status = 'confirmed';
  if v_count = v_goal then
    update profiles set plan = 'plus', plus_source = 'referral', plus_until = greatest(coalesce(plus_until, now()), now()) + make_interval(months => v_months) where id = v_referrer;
  end if;
end $$;
revoke all on function public.confirm_referral(uuid) from public, anon, authenticated;
-- 0014's self-serve trial, as live.
create or replace function public.start_plus_trial() returns json
language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_until timestamptz := now() + interval '7 days';
begin
  if v_me is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if is_plus(v_me) then return json_build_object('ok', false, 'reason', 'already-plus'); end if;
  if exists (select 1 from profiles where id = v_me and trial_used_at is not null) then return json_build_object('ok', false, 'reason', 'used'); end if;
  insert into profiles (id, plan, plus_until, plus_source, trial_used_at) values (v_me, 'plus', v_until, 'trial', now())
  on conflict (id) do update set plan = 'plus', plus_until = v_until, plus_source = 'trial', trial_used_at = now();
  return json_build_object('ok', true, 'until', v_until);
end $$;
revoke all on function public.start_plus_trial() from public, anon;
grant execute on function public.start_plus_trial() to authenticated;
grant usage on schema public to authenticated, anon, service_role;
grant select, insert, update on public.profiles to service_role;
