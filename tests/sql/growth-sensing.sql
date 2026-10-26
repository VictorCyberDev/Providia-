-- Sensing layer (0068): k-anonymity, aggregate-only output, read-only functions, PII-safe search terms. Rolls back.
\set ON_ERROR_STOP on
begin;

do $$
declare r jsonb; i int; u uuid; n int; src text;
begin
  -- 6 distinct visitors do "search"; 4 distinct visitors do "rare_event"
  for i in 1..6 loop
    insert into public.analytics_events (kind, visitor, path, name, country, session_id) values ('event', 'visitor-' || i || '-xxxx', '/explore', 'search', 'NG', 'sess-' || i || '-aaaaaaaaaaaaaaaa');
  end loop;
  for i in 1..4 loop
    insert into public.analytics_events (kind, visitor, path, name, country) values ('event', 'rare-' || i || '-xxxxxxx', '/x', 'rare_event', 'NG');
  end loop;
  for i in 1..6 loop insert into public.analytics_events (kind, visitor, path, country, referrer) values ('view', 'v-' || i || '-xxxxxxxx', '/s/chevening', 'NG', 'google.com'); end loop;
  for i in 1..3 loop insert into public.analytics_events (kind, visitor, path, country, referrer) values ('view', 'w-' || i || '-xxxxxxxx', '/s/small', 'GH', 'example.org'); end loop;

  r := public.growth_sense_events(current_date, current_date);
  assert jsonb_array_length(r) = 1 and r->0->>'name' = 'search', 'only the 6-visitor event cell is emitted, got ' || r::text;
  assert (r->0->>'visitors')::int = 6, 'visitor count';
  r := public.growth_sense_pages(current_date, current_date);
  assert jsonb_array_length(r) = 1 and r->0->>'path' = '/s/chevening', 'only the 6-visitor page cell is emitted';
  r := public.growth_sense_referrers(current_date, current_date);
  assert jsonb_array_length(r) = 1 and r->0->>'referrer' = 'google.com', 'only the 6-visitor referrer cell is emitted';

  -- user_state: 6 users save opp-a, 2 users save opp-b
  for i in 1..6 loop
    insert into auth.users (id, email) values (gen_random_uuid(), 'sense' || i || '@x.test') returning id into u;
    insert into public.user_state (user_id, state) values (u, jsonb_build_object('saved', case when i <= 2 then '["opp-a","opp-b"]'::jsonb else '["opp-a"]'::jsonb end,
        'applications', '[{"oppId":"opp-a","status":"in-progress"}]'::jsonb, 'routines', '[{"on":true}]'::jsonb));
  end loop;
  r := public.growth_sense_user_state();
  assert jsonb_array_length(r->'savedByOpportunity') = 1 and r->'savedByOpportunity'->0->>'opportunityId' = 'opp-a', 'opp-b (2 users) suppressed';
  assert (r->'savedByOpportunity'->0->>'users')::int = 6, 'opp-a has 6 users';
  assert (r->>'totalUsers')::int = 6, 'totalUsers emitted at >=5';
  assert (r->>'usersWithReminders')::int = 6, 'reminders aggregate';
  assert r::text !~ 'sense[0-9]@x.test', 'no emails in output';
  assert r::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}', 'no user ids in output';
  delete from public.user_state where user_id in (select id from auth.users where email like 'sense%');
  r := public.growth_sense_user_state();
  assert r->'totalUsers' = 'null'::jsonb, 'totalUsers suppressed when fewer than 5 users exist';

  -- search terms: PII-looking terms rejected, k enforced
  assert not public.growth_record_search_term('mail me at a@b.com', true, 'visitor-aaaa1111'), 'email-like term rejected';
  assert not public.growth_record_search_term('call 08012345678', true, 'visitor-aaaa1111'), 'phone-like term rejected';
  assert not public.growth_record_search_term('x', true, 'visitor-aaaa1111'), 'too short rejected';
  for i in 1..5 loop perform public.growth_record_search_term('  Chevening   Deadline ', true, 'sv-' || i || '-aaaaaaaa', 'NG'); end loop;
  for i in 1..2 loop perform public.growth_record_search_term('obscure thing', true, 'sx-' || i || '-aaaaaaaa', 'NG'); end loop;
  r := public.growth_sense_search_terms(current_date, current_date);
  assert jsonb_array_length(r) = 1 and r->0->>'term' = 'chevening deadline', 'normalised term, rare term suppressed: ' || r::text;
  assert (r->0->>'zeroResultSearchers')::int = 5, 'zero-result searchers counted';

  -- referral aggregates need 5 distinct referrers
  r := public.growth_sense_referrals(current_date - 1, current_date);
  assert r = '[]'::jsonb, 'no referral cell without 5 referrers';

  -- feature detection
  r := public.growth_sense_available();
  assert (r->>'analytics_events')::boolean and (r->>'user_state')::boolean, 'feature detect';
  r := public.growth_sense_learning(current_date - 1, current_date);
  assert r is null or jsonb_typeof(r) = 'array', 'learning aggregate returns array or null';

  -- every sense function is read-only: no write keyword in its body
  for src in select p.proname from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
             where ns.nspname = 'public' and p.proname like 'growth\_sense\_%' and p.prosrc ~* '\m(insert\s+into|update\s+\w+\s+set|delete\s+from|truncate|drop|alter)\M' loop
    raise exception 'sense function % contains a write', src;
  end loop;
  assert not exists (select 1 from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace where ns.nspname = 'public' and p.proname like 'growth\_sense\_%' and p.provolatile = 'v'), 'sense functions are stable';
end $$;

-- clients cannot call sensing functions
set local role authenticated;
do $$ begin
  begin perform public.growth_sense_events(current_date, current_date); assert false, 'authenticated called sensing';
  exception when insufficient_privilege then null; end;
  begin perform public.growth_record_search_term('chevening', true, 'visitor-aaaa1111'); assert false, 'authenticated wrote a search term';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
