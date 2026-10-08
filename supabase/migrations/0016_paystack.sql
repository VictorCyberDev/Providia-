-- 0016_paystack: Paystack payments for Plus, with per-payment entitlement accounting.
--
-- Model (simple, not a subscription system):
--   * Each confirmed payment row records the Plus window it grants: starts_at → ends_at (months × 30 days).
--   * Paid time lives in its own column, profiles.paid_until = the end of the last window of all applied,
--     non-refunded payments, recomputed from those rows (never by subtracting from an aggregate date).
--   * Trial, referral and admin Plus stay in the existing plan / plus_until and are never changed by payments,
--     so admin indefinite Plus (plan = 'plus', plus_until IS NULL) can't be shortened or given an end date.
--   * A payment made while a dated trial/referral/admin period is running starts after it ("stacked_after",
--     recorded once when the payment is applied), so those days aren't lost.
--   * Windows of a person's payments are laid end to end in the order they were applied; a refund removes
--     that payment's window and the others are recomputed (each still gets its full length from no earlier than
--     its own payment date).
--   * is_plus / my_plan treat paid_until as Plus as well.
--
-- Touches only: public.payments (existing, empty, unused until now), one new column on public.profiles,
-- and the is_plus / my_plan functions. Does not touch user_state, auth, Vault/storage, the trial or referral
-- functions. Every statement is idempotent.
--
-- Rollback (in this order):
--   create or replace function public.is_plus(p_user uuid) returns boolean language sql stable security definer
--     set search_path = public as $f$ select coalesce((select plan = 'plus' and (plus_until is null or plus_until > now())
--     from profiles where id = p_user), false); $f$;
--   create or replace function public.my_plan() returns json language sql stable security definer set search_path = public
--     as $f$ select json_build_object('plus', is_plus(auth.uid()), 'plusUntil', plus_until, 'source', plus_source,
--     'trialUsed', trial_used_at is not null) from profiles where id = auth.uid(); $f$;
--   drop function if exists public.refund_paystack_payment(text);
--   drop function if exists public.apply_paystack_payment(text, timestamptz, text);
--   drop function if exists public.recompute_paid_plus(uuid);
--   alter table public.profiles drop column if exists paid_until;
--   alter table public.payments drop column if exists ends_at, drop column if exists starts_at,
--     drop column if exists stacked_after, drop column if exists refunded_at, drop column if exists applied_at,
--     drop column if exists channel, drop column if exists currency, drop column if exists months;
-- (Payment rows themselves are kept for the records; nobody keeps paid Plus after the rollback.)

-- 1. Payment rows: what was bought, when it was applied/refunded, and the window it grants.
alter table public.payments add column if not exists months int not null default 1;
alter table public.payments add column if not exists currency text not null default 'NGN';
alter table public.payments add column if not exists channel text;
alter table public.payments add column if not exists applied_at timestamptz;
alter table public.payments add column if not exists refunded_at timestamptz;
alter table public.payments add column if not exists stacked_after timestamptz;
alter table public.payments add column if not exists starts_at timestamptz;
alter table public.payments add column if not exists ends_at timestamptz;
create index if not exists payments_user_applied on public.payments (user_id, applied_at);

-- 2. Paid Plus, kept apart from trial/referral/admin Plus.
alter table public.profiles add column if not exists paid_until timestamptz;

-- 3. Recompute one person's paid windows and paid_until from their applied, non-refunded payments. Server only.
create or replace function public.recompute_paid_plus(p_user uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_cursor timestamptz := null;
  v_start timestamptz;
begin
  insert into profiles (id) values (p_user) on conflict (id) do nothing;
  perform 1 from profiles where id = p_user for update; -- serialise concurrent applies/refunds for this person
  for r in
    select id, applied_at, stacked_after, months from payments
     where user_id = p_user and applied_at is not null and refunded_at is null
     order by applied_at, id
  loop
    v_start := greatest(r.applied_at, coalesce(v_cursor, r.applied_at), coalesce(r.stacked_after, r.applied_at));
    v_cursor := v_start + make_interval(days => 30 * least(greatest(r.months, 1), 12));
    update payments set starts_at = v_start, ends_at = v_cursor where id = r.id;
  end loop;
  update payments set starts_at = null, ends_at = null where user_id = p_user and refunded_at is not null;
  update profiles set paid_until = v_cursor where id = p_user;
  return v_cursor;
end $$;

-- 4. Apply a payment that the server has ALREADY verified with Paystack (status, amount, currency checked in code).
--    Applies each reference at most once; returns the new paid_until, or null if it was already applied/refunded.
create or replace function public.apply_paystack_payment(p_reference text, p_paid_at timestamptz, p_channel text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_stack timestamptz;
begin
  select user_id into v_user from payments where reference = p_reference;
  if v_user is null then return null; end if;
  perform 1 from profiles where id = v_user for update;
  -- Days of a dated trial/referral/admin period still to run are kept: the payment starts after them.
  select case when plan = 'plus' and plus_until is not null and plus_until > now() then plus_until end
    into v_stack from profiles where id = v_user;
  update payments
     set status = 'success', paid_at = coalesce(p_paid_at, now()), channel = left(p_channel, 40),
         applied_at = now(), stacked_after = v_stack
   where reference = p_reference and applied_at is null and refunded_at is null;
  if not found then return null; end if;
  return recompute_paid_plus(v_user);
end $$;

-- 5. Refund or reversal: removes that payment's window once; other payments are recomputed. Returns true the first
--    time, false if unknown or already refunded.
create or replace function public.refund_paystack_payment(p_reference text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  update payments set status = 'refunded', refunded_at = now()
   where reference = p_reference and refunded_at is null
  returning user_id into v_user;
  if v_user is null then return false; end if;
  perform recompute_paid_plus(v_user);
  return true;
end $$;

revoke all on function public.recompute_paid_plus(uuid) from public, anon, authenticated;
revoke all on function public.apply_paystack_payment(text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.refund_paystack_payment(text) from public, anon, authenticated;
grant execute on function public.recompute_paid_plus(uuid) to service_role;
grant execute on function public.apply_paystack_payment(text, timestamptz, text) to service_role;
grant execute on function public.refund_paystack_payment(text) to service_role;

-- 6. Plus = trial/referral/admin Plus (unchanged rule) OR paid time still running.
create or replace function public.is_plus(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select (plan = 'plus' and (plus_until is null or plus_until > now())) or coalesce(paid_until > now(), false)
                     from profiles where id = p_user), false);
$$;

-- my_plan: plusUntil is null for indefinite Plus, otherwise the later of the dated period and paid time.
create or replace function public.my_plan() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'plus', is_plus(auth.uid()),
    'plusUntil', case
      when plan = 'plus' and plus_until is null then null
      else greatest(case when plan = 'plus' and plus_until > now() then plus_until end, case when paid_until > now() then paid_until end)
    end,
    'source', case
      when paid_until > now() and not (plan = 'plus' and (plus_until is null or plus_until >= paid_until)) then 'paystack'
      else plus_source
    end,
    'trialUsed', trial_used_at is not null)
  from profiles where id = auth.uid();
$$;
