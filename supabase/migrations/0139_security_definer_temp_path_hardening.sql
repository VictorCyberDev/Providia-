-- Harden every public/private SECURITY DEFINER function against temporary-schema shadowing.
-- PostgreSQL searches pg_temp first for relations unless pg_temp is explicitly last.
-- Preserve each function's existing schema order, make pg_catalog first, and pg_temp last.
do $migration$
declare
  f record;
  v_path text;
  v_parts text[];
  v_schema text;
begin
  for f in
    select n.nspname,
           p.proname,
           pg_get_function_identity_arguments(p.oid) as identity_args,
           cfg
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      cross join lateral unnest(p.proconfig) as cfg
     where p.prosecdef
       and n.nspname in ('public', 'private')
       and cfg like 'search_path=%'
       and cfg !~ '(^|,\\s*)pg_temp(\\s*,|$)'
  loop
    v_path := substring(f.cfg from length('search_path=') + 1);
    v_parts := regexp_split_to_array(v_path, '\\s*,\\s*');
    v_path := 'pg_catalog';

    foreach v_schema in array v_parts loop
      if v_schema <> ''
         and v_schema <> 'pg_catalog'
         and v_schema <> 'pg_temp' then
        v_path := v_path || ', ' || v_schema;
      end if;
    end loop;

    v_path := v_path || ', pg_temp';
    execute format(
      'alter function %I.%I(%s) set search_path to %s',
      f.nspname,
      f.proname,
      f.identity_args,
      v_path
    );
  end loop;
end
$migration$;

-- Fail the migration if any SECURITY DEFINER routine in the API/private schemas
-- still lacks an explicit pg_temp-last search path.
do $validation$
declare
  v_unsafe integer;
begin
  select count(*)
    into v_unsafe
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    cross join lateral unnest(coalesce(p.proconfig, '{}'::text[])) as cfg
   where p.prosecdef
     and n.nspname in ('public', 'private')
     and cfg like 'search_path=%'
     and cfg !~ 'pg_temp\\s*$';

  if v_unsafe > 0 then
    raise exception 'SECURITY DEFINER search_path hardening incomplete: % functions remain', v_unsafe;
  end if;
end
$validation$;
