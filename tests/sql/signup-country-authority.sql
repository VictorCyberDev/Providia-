-- STAGING ONLY: run after staged migration 0140 then 0141. READ ONLY.
-- Use project SQL console with appropriate administrative permission.
-- This file must never insert fake learner/permission data in production.
do $check$
begin
  if to_regclass('public.signup_legacy_exemptions') is null
     or to_regclass('public.signup_country_confirmations') is null
     or to_regclass('public.signup_terms_acceptance_history') is null then
    raise exception 'M04 service-only completion tables not installed';
  end if;
  if has_table_privilege('authenticated','public.signup_country_confirmations','SELECT')
     or has_table_privilege('authenticated','public.signup_country_confirmations','INSERT')
     or has_table_privilege('authenticated','public.signup_country_confirmations','UPDATE')
     or has_table_privilege('authenticated','public.signup_legacy_exemptions','SELECT')
     or has_table_privilege('authenticated','public.signup_legacy_exemptions','INSERT')
     or has_table_privilege('anon','public.signup_country_confirmations','SELECT')
     or has_table_privilege('authenticated','public.signup_terms_acceptance_history','SELECT')
     or has_table_privilege('authenticated','public.signup_terms_acceptance_history','INSERT')
  then
    raise exception 'M04 private table permission regression';
  end if;
  if has_function_privilege('authenticated',
       'public.record_signup_country_confirmation(uuid,text,text)','EXECUTE')
  then
    raise exception 'Untrusted clients may call privileged completion RPC';
  end if;
  if not has_function_privilege('service_role',
       'public.record_signup_country_confirmation(uuid,text,text)','EXECUTE')
  then
    raise exception 'Service role cannot finalize verified signup';
  end if;
  if not exists (select 1 from pg_class where oid='public.signup_country_confirmations'::regclass and relrowsecurity)
     or not exists (select 1 from pg_class where oid='public.signup_legacy_exemptions'::regclass and relrowsecurity)
     or not exists (select 1 from pg_class where oid='public.signup_terms_acceptance_history'::regclass and relrowsecurity)
  then
    raise exception 'M04 private ledger RLS disabled';
  end if;
end
$check$;

-- Inspect counts, no identities. A post-rollout new account must NOT be
-- present in the migration-time exemption set.
select (select count(*) from auth.users) auth_accounts,
       (select count(*) from public.signup_legacy_exemptions) grandfathered_accounts,
       (select count(*) from public.signup_country_confirmations) confirmed_post_migration;
