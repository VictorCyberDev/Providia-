-- M04: add durable, explicit country and Terms confirmation to existing profiles.
-- Additive and legacy safe. DO NOT backfill 'confirmed' from IP or old non-empty country.
-- Commission only after authenticated email + Google staging tests and approved migration review.
alter table public.profiles
  add column if not exists country_confirmed_at timestamptz,
  add column if not exists signup_terms_accepted_at timestamptz,
  add column if not exists signup_terms_version text;

do $m04$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_country_completion_consistent'
  ) then
    alter table public.profiles
      add constraint profiles_country_completion_consistent
      check (
        country_confirmed_at is null
        or (
          country ~ '^[A-Z]{2}$'
          and signup_terms_accepted_at is not null
          and signup_terms_version is not null
        )
      ) not valid;
  end if;
end
$m04$;

-- A new signup's completed state is country_confirmed_at NOT NULL plus signed Terms;
-- auth.users creation itself remains independently recoverable and is not a completion event.
-- Existing RLS policies and historic profiles remain unchanged.
