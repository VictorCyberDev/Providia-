-- Control Room helpers (0100): k-anonymity floor, honest missing-source and error states, and service-role-only access.
\set ON_ERROR_STOP on
begin;

do $$
declare r jsonb;
begin
  -- Scalar floor: zero and >= 5 are shown, 1..4 are suppressed and never appear as a number.
  assert (public.control_room_floor_n(0)->>'n')::int = 0 and not (public.control_room_floor_n(0)->>'suppressed')::boolean, 'zero is a real zero';
  assert public.control_room_floor_n(4)->'n' = 'null'::jsonb and (public.control_room_floor_n(4)->>'suppressed')::boolean, '4 is suppressed';
  assert public.control_room_floor_n(1)->'n' = 'null'::jsonb, '1 is suppressed';
  assert (public.control_room_floor_n(5)->>'n')::int = 5, '5 is shown';
  assert public.control_room_floor_n(null)->'n' = 'null'::jsonb, 'null stays null';

  -- Breakdown floor: small buckets removed (not merged), total withheld when anything is hidden.
  r := public.control_room_floor_rows('[{"label":"a","n":7},{"label":"b","n":5},{"label":"c","n":4},{"label":"d","n":1}]');
  assert jsonb_array_length(r->'rows') = 2, 'only buckets >= 5 remain';
  assert (r->>'hidden_buckets')::int = 2, 'hidden bucket count reported, got ' || (r->>'hidden_buckets');
  assert r->'total' = 'null'::jsonb, 'total withheld so a hidden bucket cannot be recovered by subtraction';
  assert r::text !~ '"label": ?"[cd]"', 'hidden labels are not present anywhere in the output';
  r := public.control_room_floor_rows('[{"label":"a","n":7},{"label":"b","n":5}]');
  assert (r->>'total')::int = 12 and (r->>'hidden_buckets')::int = 0, 'total shown when nothing hidden';
  r := public.control_room_floor_rows('[]');
  assert jsonb_array_length(r->'rows') = 0 and (r->>'total')::int = 0, 'empty input is a real empty breakdown';
  r := public.control_room_floor_rows('[{"label":"a","k":9},{"label":"b","k":2}]', 'k');
  assert jsonb_array_length(r->'rows') = 1, 'custom count key';

  -- Probe: ok / not_connected / unavailable, and $1 carries the as-of time.
  r := public.control_room_probe('select to_jsonb($1::timestamptz)', '{}', '2026-01-02 03:04:05+00');
  assert r->>'state' = 'ok' and (r->>'value') like '2026-01-02T03:04:05%', 'ok state carries the value computed at the as-of time: ' || r::text;
  r := public.control_room_probe('select 1::jsonb', array['public.no_such_table_zzz', 'public.profiles']);
  assert r->>'state' = 'not_connected' and r->'missing' = '["public.no_such_table_zzz"]'::jsonb, 'missing table is not_connected, never a zero: ' || r::text;
  assert not r ? 'value', 'a not_connected metric carries no value';
  r := public.control_room_probe('select 1/0');
  assert r->>'state' = 'unavailable' and r->>'reason' like '%division by zero%', 'error is isolated into unavailable: ' || r::text;
  assert not r ? 'value', 'an unavailable metric carries no value';
  r := public.control_room_probe('select pg_catalog.pg_sleep(0.05)::text::jsonb');
  assert r->>'state' = 'unavailable', 'sql that fails to produce json is unavailable';
end $$;

-- Access: only the service role may run the read models; clients cannot.
set local role anon;
do $$ begin
  begin perform public.control_room_opportunity(); assert false, 'anon ran a control room function';
  exception when insufficient_privilege then null; end;
  begin perform public.control_room_probe('select 1::jsonb'); assert false, 'anon ran the probe';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin perform public.control_room_career(); assert false, 'authenticated ran a control room function';
  exception when insufficient_privilege then null; end;
  begin perform public.control_room_learning(); assert false, 'authenticated ran the learning read model';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role service_role;
do $$ begin
  assert public.control_room_opportunity()->'metrics' ? 'queue', 'service role can read the opportunity model';
end $$;
reset role;

-- Every control_room function is closed to clients (a future function cannot be added without being covered).
do $$
declare bad text;
begin
  select string_agg(p.oid::regprocedure::text, ', ') into bad
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%'
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'));
  assert bad is null, 'client-executable control room functions: ' || coalesce(bad, '');
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' and p.prosecdef),
    'no control room function is SECURITY DEFINER';
end $$;
rollback;
