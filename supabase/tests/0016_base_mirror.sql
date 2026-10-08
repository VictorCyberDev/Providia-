-- Mirror of the production pieces 0016 touches (from the live definitions read earlier), on a throwaway database.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text default '', plan text not null default 'free' check (plan in ('free','plus')),
  plus_until timestamptz, plus_source text, trial_used_at timestamptz);
create table public.payments (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  provider text not null default 'paystack', reference text unique not null,
  amount_kobo int not null, status text not null, paid_at timestamptz, created_at timestamptz not null default now());
grant all on public.profiles, public.payments to service_role;
-- current production definitions (before 0016)
create or replace function public.is_plus(p_user uuid) returns boolean language sql stable security definer set search_path to 'public' as $function$
  select coalesce((select plan = 'plus' and (plus_until is null or plus_until > now()) from profiles where id = p_user), false);
$function$;
revoke all on function public.is_plus(uuid) from public, anon, authenticated;
create or replace function public.my_plan() returns json language sql stable security definer set search_path to 'public' as $function$
  select json_build_object('plus', is_plus(auth.uid()), 'plusUntil', plus_until, 'source', plus_source, 'trialUsed', trial_used_at is not null)
  from profiles where id = auth.uid();
$function$;
