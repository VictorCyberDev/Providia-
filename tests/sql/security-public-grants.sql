-- Security review (public surfaces): the privilege boundary of every machine-facing interface, asserted against the real catalogue after
-- all migrations. Proves what the TypeScript allowlists only promise:
--   1. the growth operator role (growth_owner) and the experiments role (experiments_owner) can touch growth_* / experiment_* tables only: nothing in
--      auth, private, payments, subscriptions, profiles, learner_evidence, learn_*, mastery_*, provider or opportunity tables;
--   2. neither role can log in, is a superuser or bypasses RLS;
--   3. every growth_api_* / experiments_api_* function is SECURITY DEFINER and owned by that role, and no client role can execute it;
--   4. no SECURITY DEFINER function is callable by anon or authenticated except the reviewed list of member-facing functions;
--   5. every public table has RLS enabled, and no machine-facing table is readable by anon or authenticated (the one reviewed exception is
--      referral_links, own rows by policy); the public views are security_invoker.
-- A new migration that breaks any of these fails here. Run by scripts/rehearse-migrations.sh; read-only.
\set ON_ERROR_STOP on

do $$
declare r record; bad text[]; role_name text;
begin
  -- 1. table privileges of the two machine roles
  foreach role_name in array array['growth_owner', 'experiments_owner'] loop
    bad := '{}';
    for r in
      select n.nspname, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'auth', 'private', 'storage', 'vault', 'cron', 'net') and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and exists (select 1 from unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) p where has_table_privilege(role_name, c.oid, p))
    loop
      if not (r.nspname = 'public' and (r.relname like 'growth\_%' or (role_name = 'experiments_owner' and r.relname like 'experiment\_%'))) then bad := bad || (r.nspname || '.' || r.relname); end if;
    end loop;
    assert cardinality(bad) = 0, role_name || ' holds privileges outside its own tables: ' || array_to_string(bad, ', ');
    -- 2. not a login, superuser or RLS-bypassing role
    assert exists (select 1 from pg_roles where rolname = role_name and not rolcanlogin and not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb), role_name || ' must be a plain nologin role';
    -- sequences and schemas: nothing beyond usage on public
    assert not exists (select 1 from pg_namespace n where n.nspname in ('auth', 'private', 'storage', 'vault', 'cron', 'net') and has_schema_privilege(role_name, n.oid, 'usage')), role_name || ' can use a Supabase-managed schema';
    assert not has_schema_privilege(role_name, 'public', 'create'), role_name || ' can create objects in public';
  end loop;
  -- sensitive tables, named, so a rename cannot hide a regression
  for r in select unnest(array['profiles', 'payments', 'subscriptions', 'user_state', 'learner_evidence', 'learn_certificates', 'learn_enrollments', 'referral_rewards', 'referral_attributions', 'widget_partner_keys', 'partner_suppressions', 'provider_contacts']) as t loop
    if to_regclass('public.' || r.t) is not null then
      assert not has_table_privilege('growth_owner', 'public.' || r.t, 'select') and not has_table_privilege('experiments_owner', 'public.' || r.t, 'select'), 'a machine role can read ' || r.t;
    end if;
  end loop;
  assert not has_table_privilege('growth_owner', 'auth.users', 'select') and not has_table_privilege('experiments_owner', 'auth.users', 'select'), 'auth.users is not readable by a machine role';
end $$;

do $$
declare r record; bad text[] := '{}';
  allowed text[] := array['ai_take', 'ai_take_draft', 'ai_take_feature', 'ai_take_letter', 'cancel_account_deletion', 'claim_letterhead', 'claim_referral', 'declare_skill', 'my_letterhead_quota', 'my_plan', 'my_referral_progress', 'request_account_deletion', 'request_letterhead'];
begin
  -- 3. operator functions: definer, owned by the role, closed to clients
  for r in select p.proname, p.prosecdef, pg_get_userbyid(p.proowner) owner, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'growth\_api\_%' or p.proname like 'experiments\_api\_%') loop
    assert r.prosecdef, r.proname || ' must be SECURITY DEFINER';
    assert r.owner = case when r.proname like 'growth%' then 'growth_owner' else 'experiments_owner' end, r.proname || ' owner is ' || r.owner;
    assert not has_function_privilege('anon', r.oid, 'execute') and not has_function_privilege('authenticated', r.oid, 'execute'), r.proname || ' is callable by a client role';
    assert has_function_privilege('service_role', r.oid, 'execute'), r.proname || ' is not callable by the server';
  end loop;
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'growth\_api\_%') >= 25, 'the growth verbs exist';
  -- 4. no other SECURITY DEFINER function is open to clients
  for r in select p.proname, p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prosecdef and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) loop
    if not (r.proname = any (allowed)) then bad := bad || r.proname::text; end if;
  end loop;
  assert cardinality(bad) = 0, 'SECURITY DEFINER functions callable by clients that are not on the reviewed list: ' || array_to_string(bad, ', ');
  -- the reviewed member-facing functions are never open to anon
  for r in select unnest(allowed) as f loop
    for bad in select array_agg(p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = r.f and has_function_privilege('anon', p.oid, 'execute') loop
      assert bad is null, 'a member function is callable by anon: ' || coalesce(array_to_string(bad, ', '), '');
    end loop;
  end loop;
end $$;

do $$
declare r record; bad text[] := '{}';
begin
  -- 5. RLS everywhere; machine-facing tables closed to clients
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity loop bad := bad || r.relname::text; end loop;
  assert cardinality(bad) = 0, 'tables without row level security: ' || array_to_string(bad, ', ');
  bad := '{}';
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p')
              and c.relname ~ '^(growth|partner|referral|ambassador|widget|experiment|distribution|authority|today|source|provider|opportunity|twin|analytics|indexnow)'
              and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete')
                   or has_table_privilege('authenticated', c.oid, 'insert') or has_table_privilege('authenticated', c.oid, 'update') or has_table_privilege('authenticated', c.oid, 'delete')) loop
    bad := bad || r.relname::text;
  end loop;
  assert cardinality(bad) = 0, 'machine-facing tables writable (or anon readable) by a client role: ' || array_to_string(bad, ', ');
  bad := '{}';
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname ~ '^(growth|partner|referral|ambassador|widget|experiment|distribution|authority|source|provider|opportunity|analytics|indexnow)'
              and has_table_privilege('authenticated', c.oid, 'select') loop
    bad := bad || r.relname::text;
  end loop;
  -- the reviewed exceptions: a member may read their own links by policy (0075) and an ambassador their own missions by policy (0130, "ambassador own missions select")
  assert bad <@ array['referral_links', 'ambassador_missions'], 'machine-facing tables readable by authenticated beyond the reviewed list: ' || array_to_string(bad, ', ');
  -- every view a client can read is security_invoker, so it cannot widen what RLS allows
  bad := '{}';
  for r in select c.relname, c.reloptions from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'v' and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select')) loop
    if r.reloptions is null or not ('security_invoker=true' = any (r.reloptions)) then bad := bad || r.relname::text; end if;
  end loop;
  assert cardinality(bad) = 0, 'client-readable views that are not security_invoker: ' || array_to_string(bad, ', ');
end $$;
