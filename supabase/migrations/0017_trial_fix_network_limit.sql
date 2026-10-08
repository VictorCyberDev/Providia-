-- 0017: fix the 7-day Plus trial, allow one trial per network, and make the referral reward 3 months.
--
-- 1. The trial never worked: 0014's start_plus_trial() writes plus_source = 'trial', but 0001's check constraint only
--    allows 'paid' / 'referral' / 'admin', so every trial was rejected. The constraint now also accepts 'trial'.
-- 2. One trial per network: the server records a keyed one-way code of the network address (HMAC of the IPv4 address,
--    or of the IPv6 /64 network, made in /api/plus/trial with a server-only key) — never the address itself — in
--    private.trial_claims, kept for trial_ip_window_days (365) and then deleted. A network that already used
--    trial_ip_max (1) trials in that window can't start another, whichever account asks.
--    start_plus_trial_for() is server-only (service_role); the old self-serve start_plus_trial() is no longer callable
--    by users, because it skipped the network check.
-- 3. Referral reward: 3 months of Plus (was 12) for reaching the referral goal (unchanged at 200).
--
-- Touches: one check constraint on public.profiles, a new private table, three private.settings rows, one new function,
-- and execute rights on start_plus_trial(). No existing rows are changed apart from the referral_reward_months setting.
--
-- Rollback (in this order):
--   grant execute on function public.start_plus_trial() to authenticated;
--   drop function if exists public.start_plus_trial_for(uuid, text);
--   drop table if exists private.trial_claims;
--   delete from private.settings where key in ('trial_ip_max', 'trial_ip_window_days');
--   update private.settings set value = '12'::jsonb where key = 'referral_reward_months';
--   -- only if no profile has plus_source = 'trial':
--   alter table public.profiles drop constraint profiles_plus_source_check;
--   alter table public.profiles add constraint profiles_plus_source_check check (plus_source in ('paid','referral','admin'));

-- 1. Trial Plus is a valid source.
alter table public.profiles drop constraint if exists profiles_plus_source_check;
alter table public.profiles add constraint profiles_plus_source_check check (plus_source in ('paid', 'referral', 'admin', 'trial'));

-- 2. Trial claims per network (keyed hash only). Kept if the account is deleted, so deleting and re-joining doesn't reset it.
create table if not exists private.trial_claims (
  ip_hash text not null,
  user_id uuid references auth.users (id) on delete set null,
  claimed_at timestamptz not null default now()
);
create index if not exists trial_claims_ip on private.trial_claims (ip_hash, claimed_at);
revoke all on private.trial_claims from public, anon, authenticated;

insert into private.settings (key, value) values ('trial_ip_max', '1'::jsonb), ('trial_ip_window_days', '365'::jsonb)
on conflict (key) do nothing;

create or replace function public.start_plus_trial_for(p_user uuid, p_ip_hash text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_until timestamptz := now() + interval '7 days';
  v_max int := coalesce((select (value)::int from private.settings where key = 'trial_ip_max'), 1);
  v_days int := coalesce((select (value)::int from private.settings where key = 'trial_ip_window_days'), 365);
begin
  if p_user is null then return json_build_object('ok', false, 'reason', 'signed-out'); end if;
  if p_ip_hash is null or length(p_ip_hash) < 32 then return json_build_object('ok', false, 'reason', 'no-network'); end if;
  -- Serialise claims from the same network and for the same person, so two accounts (or two tabs) can't both slip through.
  perform pg_advisory_xact_lock(hashtext('pv-trial:' || p_ip_hash));
  insert into profiles (id) values (p_user) on conflict (id) do nothing;
  perform 1 from profiles where id = p_user for update;
  if is_plus(p_user) then return json_build_object('ok', false, 'reason', 'already-plus'); end if;
  if exists (select 1 from profiles where id = p_user and trial_used_at is not null) then return json_build_object('ok', false, 'reason', 'used'); end if;
  delete from private.trial_claims where claimed_at < now() - make_interval(days => v_days);
  if (select count(*) from private.trial_claims where ip_hash = p_ip_hash) >= v_max then
    return json_build_object('ok', false, 'reason', 'network-used');
  end if;
  update profiles set plan = 'plus', plus_until = v_until, plus_source = 'trial', trial_used_at = now() where id = p_user;
  insert into private.trial_claims (ip_hash, user_id) values (p_ip_hash, p_user);
  return json_build_object('ok', true, 'until', v_until);
end $$;
revoke all on function public.start_plus_trial_for(uuid, text) from public, anon, authenticated;
grant execute on function public.start_plus_trial_for(uuid, text) to service_role;

-- The old self-serve RPC skipped the network check, so users can no longer call it.
revoke execute on function public.start_plus_trial() from public, anon, authenticated;

-- 3. Referral reward: 3 months.
update private.settings set value = '3'::jsonb where key = 'referral_reward_months';
