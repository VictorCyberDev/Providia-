-- Disposable CI fixture only. Never run against a linked or live project.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
create table public.profiles (id uuid primary key references auth.users(id), country text, updated_at timestamptz);
insert into auth.users values ('00000000-0000-4000-8000-000000000001', now());
insert into public.profiles (id, country) values ('00000000-0000-4000-8000-000000000001','NG');
\ir ../migrations/0140_signup_country_confirmation.sql
\ir ../migrations/0141_signup_completion_authority.sql
\ir ../../tests/sql/signup-country-authority.sql
insert into auth.users values ('00000000-0000-4000-8000-000000000002', now());
insert into public.profiles (id) values ('00000000-0000-4000-8000-000000000002');
insert into auth.users values ('00000000-0000-4000-8000-000000000003', null);
insert into public.profiles (id) values ('00000000-0000-4000-8000-000000000003');

set role service_role;
select public.record_signup_country_confirmation('00000000-0000-4000-8000-000000000002','NG','v1.0');
select public.record_signup_country_confirmation('00000000-0000-4000-8000-000000000002','NG','v1.0');
select public.record_signup_country_confirmation('00000000-0000-4000-8000-000000000002','ZA','v1.1.0');
do $check$
begin
  begin
    perform public.record_signup_country_confirmation('00000000-0000-4000-8000-000000000002','NG','v1.0-draft');
    raise exception 'noncanonical version unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm <> 'invalid-signup-confirmation' then raise; end if;
  end;
  begin
    perform public.record_signup_country_confirmation('00000000-0000-4000-8000-000000000003','NG','v1.0');
    raise exception 'unverified account unexpectedly accepted';
  exception when raise_exception then
    if sqlerrm <> 'unverified-or-missing-user' then raise; end if;
  end;
end
$check$;
reset role;
\ir ../migrations/0140_signup_country_confirmation.sql
\ir ../migrations/0141_signup_completion_authority.sql
\ir ../../tests/sql/signup-country-authority.sql
do $check$
begin
  if (select count(*) from public.signup_legacy_exemptions) <> 1
     or not exists (select 1 from public.signup_legacy_exemptions where user_id='00000000-0000-4000-8000-000000000001')
  then raise exception 'legacy snapshot was lost or reseeded'; end if;
  if (select count(*) from public.signup_terms_acceptance_history) <> 2
     or not exists (select 1 from public.signup_terms_acceptance_history where user_id='00000000-0000-4000-8000-000000000002' and terms_version='v1.0')
  then raise exception 'Terms history was lost or duplicated'; end if;
  if (select count(*) from public.signup_country_confirmations) <> 1
     or not exists (select 1 from public.profiles where id='00000000-0000-4000-8000-000000000002' and country='ZA' and signup_terms_version='v1.1.0' and country_confirmed_at is not null)
  then raise exception 'confirmed profile projection mismatch'; end if;
end
$check$;
