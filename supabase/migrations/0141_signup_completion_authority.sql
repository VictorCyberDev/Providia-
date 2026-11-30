-- 0141: server-authoritative country + terms completion, additive to staged 0140.
-- WARNING: rehearse in isolated Supabase staging before applying to production.
-- Migration-snapshot exemptions protect ALL auth.users existing before rollout,
-- including users with missing profiles. No date cutoff or user-editable legacy bit.
do $legacy_snapshot$
begin
  -- The snapshot must be created only ONCE. Re-running this migration cannot
  -- silently exempt new users registered after policy enforcement started.
  if to_regclass('public.signup_legacy_exemptions') is null then
    create table public.signup_legacy_exemptions (
      user_id uuid primary key references auth.users(id) on delete cascade,
      exempted_at timestamptz not null default now(),
      reason text not null default 'preexisting-user-at-policy-rollout'
    );
    insert into public.signup_legacy_exemptions (user_id)
      select id from auth.users
      on conflict (user_id) do nothing;
  end if;
end
$legacy_snapshot$;

create table if not exists public.signup_country_confirmations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),
  country_confirmed_at timestamptz not null,
  signup_terms_accepted_at timestamptz not null,
  signup_terms_version text not null check (length(signup_terms_version) between 1 and 40),
  updated_at timestamptz not null default now()
);
-- Immutable per-revision evidence: later legal Terms updates must not erase which
-- revision the learner accepted earlier. Private service-only append/insert.
create table if not exists public.signup_terms_acceptance_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null check (length(terms_version) between 1 and 40),
  accepted_at timestamptz not null,
  primary key (user_id, terms_version)
);
-- Migration is still uncommissioned. Safe backfill only from already recorded
-- authoritative ledger rows on re-run, not from untrusted public profiles.
insert into public.signup_terms_acceptance_history(user_id, terms_version, accepted_at)
select user_id, signup_terms_version, signup_terms_accepted_at
from public.signup_country_confirmations
on conflict(user_id, terms_version) do nothing;
alter table public.signup_terms_acceptance_history enable row level security;
revoke all on public.signup_terms_acceptance_history from public, anon, authenticated;
grant select, insert, update, delete on public.signup_terms_acceptance_history to service_role;

alter table public.signup_legacy_exemptions enable row level security;
alter table public.signup_country_confirmations enable row level security;
-- Neither the exemption marker nor the authoritative completion ledger can be
-- created/edited by authenticated clients even when they own profiles rows.
revoke all on public.signup_legacy_exemptions from public, anon, authenticated;
revoke all on public.signup_country_confirmations from public, anon, authenticated;
grant select, insert, update, delete on public.signup_legacy_exemptions to service_role;
grant select, insert, update, delete on public.signup_country_confirmations to service_role;

create or replace function public.record_signup_country_confirmation(
  p_user_id uuid, p_country text, p_terms_version text
) returns boolean
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if p_user_id is null or p_country is null or p_country !~ '^[A-Z]{2}$'
     or p_terms_version is null or p_terms_version !~ '^v[0-9]+\\.[0-9]+(\\.[0-9]+)?
  then raise exception 'invalid-signup-confirmation'; end if;

  if not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'unverified-or-missing-user';
  end if;

  -- Ensure profile exists. Do not change referral, consent, or legacy data.
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'profile-not-ready';
  end if;

  insert into public.signup_country_confirmations
    (user_id, country, country_confirmed_at, signup_terms_accepted_at, signup_terms_version, updated_at)
  values (p_user_id, p_country, v_now, v_now, p_terms_version, v_now)
  on conflict (user_id) do update
    set country = excluded.country,
        country_confirmed_at = case
          when public.signup_country_confirmations.country = excluded.country
          then public.signup_country_confirmations.country_confirmed_at
          else v_now end,
        signup_terms_accepted_at = case
          when public.signup_country_confirmations.signup_terms_version = excluded.signup_terms_version
          then public.signup_country_confirmations.signup_terms_accepted_at
          else v_now end,
        signup_terms_version = excluded.signup_terms_version,
        updated_at = v_now;

  insert into public.signup_terms_acceptance_history (user_id, terms_version, accepted_at)
    values (p_user_id, p_terms_version, v_now)
    on conflict(user_id, terms_version) do nothing;

  -- Public profile fields are UI projections only. The private ledger above is
  -- the sole authorization authority; a user-editable projection cannot bypass it.
  update public.profiles
    set country = p_country,
        country_confirmed_at = (select country_confirmed_at from public.signup_country_confirmations where user_id=p_user_id),
        signup_terms_accepted_at = (select signup_terms_accepted_at from public.signup_country_confirmations where user_id=p_user_id),
        signup_terms_version = (select signup_terms_version from public.signup_country_confirmations where user_id=p_user_id),
        updated_at = v_now
    where id = p_user_id;
  return true;
end;
$$;
revoke all on function public.record_signup_country_confirmation(uuid,text,text) from public, anon, authenticated;
grant execute on function public.record_signup_country_confirmation(uuid,text,text) to service_role;

-- Do NOT re-run exemption seeding after public launch. On rollback, switch
-- SIGNUP_COMPLETION_GATE=0 before reversing this migration. Drop only new
-- ledger objects after retaining a verified backup; never delete profiles.

     or length(p_terms_version) > 40
  then raise exception 'invalid-signup-confirmation'; end if;

  if not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'unverified-or-missing-user';
  end if;

  -- Ensure profile exists. Do not change referral, consent, or legacy data.
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'profile-not-ready';
  end if;

  insert into public.signup_country_confirmations
    (user_id, country, country_confirmed_at, signup_terms_accepted_at, signup_terms_version, updated_at)
  values (p_user_id, p_country, v_now, v_now, p_terms_version, v_now)
  on conflict (user_id) do update
    set country = excluded.country,
        country_confirmed_at = case
          when public.signup_country_confirmations.country = excluded.country
          then public.signup_country_confirmations.country_confirmed_at
          else v_now end,
        signup_terms_accepted_at = public.signup_country_confirmations.signup_terms_accepted_at,
        signup_terms_version = public.signup_country_confirmations.signup_terms_version,
        updated_at = v_now;

  -- Public profile fields are UI projections only. The private ledger above is
  -- the sole authorization authority; a user-editable projection cannot bypass it.
  update public.profiles
    set country = p_country,
        country_confirmed_at = (select country_confirmed_at from public.signup_country_confirmations where user_id=p_user_id),
        signup_terms_accepted_at = (select signup_terms_accepted_at from public.signup_country_confirmations where user_id=p_user_id),
        signup_terms_version = (select signup_terms_version from public.signup_country_confirmations where user_id=p_user_id),
        updated_at = v_now
    where id = p_user_id;
  return true;
end;
$$;
revoke all on function public.record_signup_country_confirmation(uuid,text,text) from public, anon, authenticated;
grant execute on function public.record_signup_country_confirmation(uuid,text,text) to service_role;

-- Do NOT re-run exemption seeding after public launch. On rollback, switch
-- SIGNUP_COMPLETION_GATE=0 before reversing this migration. Drop only new
-- ledger objects after retaining a verified backup; never delete profiles.
