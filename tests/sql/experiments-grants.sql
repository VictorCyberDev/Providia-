-- Safety boundary for M28 experiments (0080-0084): RLS on every new table, no client access, experiments_owner reaches
-- experiment/growth tables only, append-only histories, every verb definer-owned with a pinned search_path and service_role only,
-- and the SQL deny list names every concern the documentation promises. Rolls back everything it creates.
\set ON_ERROR_STOP on
begin;

do $$
declare t record; f record; bad text := ''; n int;
begin
  -- every new table has RLS enabled and no anon/authenticated privilege or policy
  for t in select c.relname, c.relrowsecurity from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           where ns.nspname = 'public' and c.relkind = 'r' and (c.relname like 'experiment\_%') loop
    assert t.relrowsecurity, t.relname || ' has no row level security';
    assert not has_table_privilege('anon', 'public.' || t.relname, 'select,insert,update,delete'), t.relname || ' is open to anon';
    assert not has_table_privilege('authenticated', 'public.' || t.relname, 'select,insert,update,delete'), t.relname || ' is open to authenticated';
    assert not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.relname and (p.roles && array['anon', 'authenticated', 'public']::name[])), t.relname || ' has a client policy';
  end loop;
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace where ns.nspname = 'public' and c.relkind = 'r' and c.relname like 'experiment\_%';
  assert n = 9, 'expected 9 experiment_* tables, found ' || n;

  -- experiments_owner holds privileges on experiment_* and the named growth_* tables only
  for t in select ns.nspname, c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
           where c.relkind in ('r', 'v', 'm', 'p', 'f') and ns.nspname not in ('pg_catalog', 'information_schema', 'pg_toast')
             and not (ns.nspname = 'public' and (c.relname like 'experiment\_%' or c.relname in ('growth_experiments', 'growth_hypotheses', 'growth_experiment_outcomes',
                      'growth_decisions', 'growth_decision_evidence', 'growth_demand_observations', 'growth_demand_objects'))) loop
    if has_table_privilege('experiments_owner', format('%I.%I', t.nspname, t.relname), 'select,insert,update,delete,truncate') then
      bad := bad || ' ' || t.nspname || '.' || t.relname;
    end if;
  end loop;
  assert bad = '', 'experiments_owner holds privileges outside its tables:' || bad;
  assert not has_schema_privilege('experiments_owner', 'auth', 'usage'), 'experiments_owner can use schema auth';
  assert not has_schema_privilege('experiments_owner', 'private', 'usage'), 'experiments_owner can use schema private';
  assert not has_schema_privilege('experiments_owner', 'public', 'create'), 'experiments_owner can create in public';
  assert not pg_has_role('experiments_owner', 'service_role', 'usage') and not pg_has_role('experiments_owner', 'authenticated', 'usage'), 'experiments_owner inherits a client role';
  for t in select unnest(array['profiles', 'referrals', 'learner_evidence', 'user_state']) as name loop
    assert not has_table_privilege('experiments_owner', 'public.' || t.name, 'select,insert,update,delete'), 'experiments_owner can reach ' || t.name;
    assert not has_table_privilege('growth_owner', 'public.' || t.name, 'select,insert,update,delete'), 'growth_owner can reach ' || t.name;
  end loop;

  -- history is append-only at the privilege level too
  for t in select unnest(array['experiment_analyses', 'experiment_decisions', 'experiment_decision_observations', 'experiment_learnings', 'experiment_audit_log']) as name loop
    assert not has_table_privilege('experiments_owner', 'public.' || t.name, 'update,delete,truncate'), t.name || ' is mutable by experiments_owner';
  end loop;
  assert not has_table_privilege('experiments_owner', 'public.growth_decisions', 'update,delete'), 'growth decisions mutable by experiments_owner';
  assert not has_table_privilege('experiments_owner', 'public.growth_decision_evidence', 'update,delete'), 'decision evidence mutable by experiments_owner';
  assert not has_table_privilege('experiments_owner', 'public.growth_demand_observations', 'insert,update,delete'), 'experiments_owner can write observations';
  assert not has_table_privilege('experiments_owner', 'public.growth_experiments', 'delete'), 'experiments deletable';
  assert not has_table_privilege('growth_owner', 'public.experiment_surfaces', 'select'), 'growth_owner reads the allow-list table';

  -- every experiments_api_* function: definer, owned by experiments_owner, pinned search_path, service_role only
  for f in select p.oid, p.proname, p.prosecdef, pg_get_userbyid(p.proowner) as owner, p.proconfig from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and (p.proname like 'experiments\_api\_%' or p.proname in ('experiments_need', 'experiments_idem_check', 'experiments_idem_store')) loop
    assert f.owner = 'experiments_owner', f.proname || ' owner is ' || f.owner;
    assert array_to_string(f.proconfig, ',') like '%search_path=public, pg_temp%', f.proname || ' search_path not pinned';
    assert not has_function_privilege('anon', f.oid, 'execute') and not has_function_privilege('authenticated', f.oid, 'execute'), f.proname || ' callable by clients';
    assert has_function_privilege('service_role', f.oid, 'execute'), f.proname || ' not callable by service_role';
    if f.proname like 'experiments\_api\_%' then assert f.prosecdef, f.proname || ' is not security definer'; end if;
  end loop;
  for f in select p.oid, p.proname, p.prosecdef, pg_get_userbyid(p.proowner) as owner from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
           where ns.nspname = 'public' and p.proname in ('experiments_prereg_problems', 'experiments_guard') loop
    assert f.prosecdef and f.owner = 'experiments_owner', f.proname || ' must be a definer function owned by experiments_owner';
    assert not has_function_privilege('anon', f.oid, 'execute') and not has_function_privilege('authenticated', f.oid, 'execute'), f.proname || ' callable by clients';
  end loop;

  -- no experiments function body mentions a protected table
  for t in select unnest(array['profiles', 'referrals', 'learner_evidence', 'user_state', 'payments', 'subscriptions', 'certificates']) as name loop
    for f in select p.proname from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
             where ns.nspname = 'public' and p.proname like 'experiments\_%' and p.prosrc ~* ('\m(from|into|update|join|table)\s+(public\.)?' || t.name || '\M') loop
      raise exception 'experiments function % references protected table %', f.proname, t.name;
    end loop;
  end loop;

  -- the deny list in SQL covers every concern the documentation promises
  assert public.experiments_surface_deny_rule('scholarship.deadline_copy') = 'scholarship_truth', 'scholarship';
  assert public.experiments_surface_deny_rule('eligibility.gate') = 'eligibility_truth', 'eligibility';
  assert public.experiments_surface_deny_rule('verification.badge') = 'verification', 'verification';
  assert public.experiments_surface_deny_rule('evidence.level') = 'evidence_rules', 'evidence';
  assert public.experiments_surface_deny_rule('readiness.score') = 'readiness_rules', 'readiness';
  assert public.experiments_surface_deny_rule('mastery.threshold') = 'mastery_rules', 'mastery';
  assert public.experiments_surface_deny_rule('certificate.issue') = 'certificates', 'certificates';
  assert public.experiments_surface_deny_rule('security.headers') = 'security', 'security';
  assert public.experiments_surface_deny_rule('auth.flow') = 'authentication', 'authentication';
  assert public.experiments_surface_deny_rule('payment.checkout') = 'payment_authority', 'payment';
  assert public.experiments_surface_deny_rule('pricing.entitlement') = 'payment_authority', 'entitlement';
  assert public.experiments_surface_deny_rule('scam.verdict') = 'scam_analysis', 'scam';
  assert public.experiments_surface_deny_rule('ranking.order') = 'ranking_truth', 'ranking';
  assert public.experiments_surface_deny_rule('copy.cta_label') is null, 'an allowed surface is not denied';
  assert public.experiments_surface_deny_rule('pricing.presentation') is null, 'pricing presentation itself is not denied (needs billing opt-in)';
  -- every allow-listed surface passes the deny list (the two lists cannot contradict each other)
  assert not exists (select 1 from public.experiment_surfaces where public.experiments_surface_deny_rule(surface_key) is not null), 'an allow-listed surface trips the deny list';
end $$;

-- clients can never read these tables or call the verbs
set local role authenticated;
do $$
begin
  begin perform count(*) from public.experiment_exposures; assert false, 'authenticated read exposures';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.growth_experiments; assert false, 'authenticated read growth_experiments';
  exception when insufficient_privilege then null; end;
  begin perform public.experiments_api_running_config('{}'); assert false, 'authenticated called a verb';
  exception when insufficient_privilege then null; end;
  begin perform public.experiments_surface_deny_rule('x'); assert false, 'authenticated called a helper';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin perform count(*) from public.experiment_decisions; assert false, 'anon read decisions';
  exception when insufficient_privilege then null; end;
  begin perform public.experiments_api_list('{}'); assert false, 'anon called the listing';
  exception when insufficient_privilege then null; end;
  begin insert into public.experiment_surfaces (surface_key, area, description) values ('copy.evil', 'product', 'x'); assert false, 'anon wrote the allow-list';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- experiments_owner, acting as itself, cannot reach protected tables or rewrite history
set local role experiments_owner;
do $$
begin
  begin perform count(*) from public.profiles; assert false, 'experiments_owner read profiles';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set plan = 'plus'; assert false, 'experiments_owner changed a plan';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.learner_evidence; assert false, 'experiments_owner read learner evidence';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from auth.users; assert false, 'experiments_owner read auth.users';
  exception when insufficient_privilege then null; end;
  begin update public.experiment_decisions set decision = 'ship'; assert false, 'experiments_owner rewrote a decision';
  exception when insufficient_privilege then null; end;
  begin delete from public.growth_decisions; assert false, 'experiments_owner deleted growth decisions';
  exception when insufficient_privilege then null; end;
  begin insert into public.experiment_surfaces (surface_key, area, description) values ('copy.sneaky', 'product', 'x'); assert false, 'experiments_owner extended the allow-list';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- growth_owner (the older verb's role) still cannot read the allow-list, and the guard still works for it
set local role growth_owner;
do $$
begin
  begin perform count(*) from public.experiment_surfaces; assert false, 'growth_owner read the allow-list';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.experiment_exposures; assert false, 'growth_owner read exposures';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
