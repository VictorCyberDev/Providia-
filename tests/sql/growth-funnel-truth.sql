-- Growth telemetry regression checks. Run after migration 0139 in an isolated SQL test database.
-- Must not expose personal browsing events or claim exact D1/D7 retention without linkage.
do $test$
declare snapshot jsonb;
begin
  snapshot := public.growth_funnel_truth_snapshot();
  if snapshot->'registrations'->>'total' is null then raise exception 'missing total registrations'; end if;
  if snapshot->'authority_distribution'->>'jobs_total' is null then raise exception 'missing distribution count'; end if;
  if snapshot->'signup_attribution'->>'attributed_accounts' is null then raise exception 'missing attributable accounts'; end if;
  if snapshot->'user_state_activation_snapshot'->>'exact_d1_return_rate' is not null
   or snapshot->'user_state_activation_snapshot'->>'exact_d7_return_rate' is not null
  then raise exception 'unjustified exact retention rates'; end if;
  if pg_has_role('anon','service_role','member') then raise exception 'unexpected role inheritance'; end if;
  if has_function_privilege('anon', 'public.growth_funnel_truth_snapshot()', 'execute')
    or has_function_privilege('authenticated','public.growth_funnel_truth_snapshot()','execute')
    or not has_function_privilege('service_role','public.growth_funnel_truth_snapshot()','execute')
  then raise exception 'aggregate snapshot ACL is too permissive'; end if;
end $test$;
