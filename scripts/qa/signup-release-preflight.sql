-- Read-only. This is metadata parity, not approval to deploy or migrate.
with rels as (
  select to_regclass('public.profiles') as profiles,
         to_regclass('public.signup_legacy_exemptions') as legacy,
         to_regclass('public.signup_country_confirmations') as country,
         to_regclass('public.signup_terms_acceptance_history') as terms,
         to_regprocedure('public.record_signup_country_confirmation(uuid,text,text)') as completion
), authority as (
  select u.rel from rels r cross join lateral unnest(array[r.legacy,r.country,r.terms]) u(rel)
), gates as (
  select 'profiles_completion_columns'::text as gate,
       coalesce((select count(*) = 3 from pg_attribute p where p.attrelid=r.profiles and not p.attisdropped and
         p.attname in ('country_confirmed_at','signup_terms_accepted_at','signup_terms_version')),false) as ready from rels r
  union all
  select 'authority_ledgers_present', count(rel)=3 from authority
  union all
  select 'authority_ledgers_rls_enabled', count(*)=3 from authority a join pg_class c on c.oid=a.rel where c.relrowsecurity
  union all
  select 'no_browser_ledger_privileges', count(*)=3 from authority a where a.rel is not null
    and not (has_table_privilege('anon',a.rel::oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
             or has_table_privilege('authenticated',a.rel::oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
  union all
  select 'signup_completion_rpc_present', completion is not null from rels
  union all
  select 'signup_completion_rpc_service_only', completion is not null
    and coalesce(has_function_privilege('service_role',completion::oid,'EXECUTE'),false)
    and not (coalesce(has_function_privilege('anon',completion::oid,'EXECUTE'),false)
             or coalesce(has_function_privilege('authenticated',completion::oid,'EXECUTE'),false))
    from rels
)
select coalesce(bool_and(ready),false) as schema_ready, count(*) filter (where ready) as passed,
       count(*) as checks, coalesce(array_agg(gate order by gate) filter (where not ready), array[]::text[]) as blockers
from gates;