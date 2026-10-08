-- 0016_paystack: Paystack payments for Plus.
-- Changes ONLY the existing (unused, empty) public.payments table and adds two server-only functions.
-- Does not touch user_state, auth, Vault, or the existing Plus/trial/referral functions.
-- Idempotent: every statement can be re-run safely.
--
-- Rollback (safe at any time; no other code depends on these until Deploy 1 is live):
--   drop function if exists public.revoke_paid_plus(uuid, int);
--   drop function if exists public.grant_paid_plus(uuid, int);
--   alter table public.payments drop column if exists refunded_at, drop column if exists applied_at,
--     drop column if exists channel, drop column if exists currency, drop column if exists months;
-- (Plus already granted by a payment stays on the profile; remove it from Admin › People if needed.)

alter table public.payments add column if not exists months int not null default 1;
alter table public.payments add column if not exists currency text not null default 'NGN';
alter table public.payments add column if not exists channel text;
alter table public.payments add column if not exists applied_at timestamptz;
alter table public.payments add column if not exists refunded_at timestamptz;

-- Adds p_days of Plus after whichever is later: now, or the current paid/trial/referral end date (so paying during a
-- trial or an active period never loses days). Plus with no end date (given by an admin) stays without an end date.
create or replace function public.grant_paid_plus(p_user uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz;
begin
  insert into profiles (id) values (p_user) on conflict (id) do nothing;
  update profiles
     set plus_until = case
           when plan = 'plus' and plus_until is null then null
           else greatest(now(), coalesce(case when plan = 'plus' then plus_until end, now())) + make_interval(days => least(greatest(p_days, 1), 400))
         end,
         plus_source = case when plan = 'plus' and plus_until is null then plus_source else 'paystack' end,
         plan = 'plus'
   where id = p_user
  returning plus_until into v_until;
  return v_until;
end $$;

-- Takes back p_days after a refund or reversal (never before now; Plus with no end date is left alone).
create or replace function public.revoke_paid_plus(p_user uuid, p_days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v_until timestamptz;
begin
  update profiles
     set plus_until = greatest(now(), plus_until - make_interval(days => least(greatest(p_days, 1), 400)))
   where id = p_user and plan = 'plus' and plus_until is not null
  returning plus_until into v_until;
  return v_until;
end $$;

revoke all on function public.grant_paid_plus(uuid, int) from public, anon, authenticated;
revoke all on function public.revoke_paid_plus(uuid, int) from public, anon, authenticated;
grant execute on function public.grant_paid_plus(uuid, int) to service_role;
grant execute on function public.revoke_paid_plus(uuid, int) to service_role;
