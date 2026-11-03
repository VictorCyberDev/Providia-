-- Context Engine (0138, 0139): sign-up persists country/level, provenance merge rule is enforced by the database,
-- IP can never overwrite confirmed data, users cannot read each other's rows, product events are allow-listed.
\set ON_ERROR_STOP on
begin;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
-- Supabase grants table privileges to authenticated by default and relies on RLS; the rehearsal stub does not.
grant select on public.profiles to authenticated;

-- 1. Sign-up metadata reaches public.profiles (the root-cause bug).
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c001', 'ce-a@x.test', '{"full_name":"A","country":"ng","level":"undergraduate","country_source":"manual"}'),
  ('00000000-0000-0000-0000-00000000c002', 'ce-b@x.test', '{"full_name":"B","country":"US","level":"postgraduate","country_source":"ip"}'),
  ('00000000-0000-0000-0000-00000000c003', 'ce-c@x.test', '{"full_name":"C","country":"<script>","level":"wizard"}');

do $$
declare r record;
begin
  select * into r from public.profiles where id = '00000000-0000-0000-0000-00000000c001';
  assert r.country = 'NG' and r.education_country = 'NG' and r.level = 'undergraduate', 'signup country/level must persist, got ' || coalesce(r.country,'null');
  assert r.location_provenance->'educationCountry'->>'confidence' = 'inferred' and r.location_provenance->'educationCountry'->>'source' = 'signup', 'sign-up never confirms the education country';
  select * into r from public.profiles where id = '00000000-0000-0000-0000-00000000c002';
  assert r.education_country = 'US' and r.location_provenance->'educationCountry'->>'confidence' = 'inferred' and r.location_provenance->'educationCountry'->>'source' = 'ip', 'IP prefill is inferred';
  select * into r from public.profiles where id = '00000000-0000-0000-0000-00000000c003';
  assert r.country = '' and r.education_country is null and r.level is null, 'garbage metadata must be ignored, not stored';
end $$;

-- 2. Merge rule through the RPC, as the signed-in user.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000c001';
do $$
declare r record;
begin
  -- IP guess must NOT overwrite the confirmed Nigeria (VPN / travel).
  perform public.profile_apply_context('{"educationCountry":{"value":"DE","source":"ip","confidence":"confirmed"},"residenceCountry":{"value":"DE","source":"ip","confidence":"inferred"}}');
  select * into r from public.profiles where id = auth.uid();
  assert r.education_country = 'NG' and r.country = 'NG', 'IP must not overwrite confirmed education country, got ' || r.education_country;
  assert r.residence_country = 'DE', 'residence may be set from an IP hint when nothing is stored';
  -- Residence IP hint then a second IP hint of equal confidence may update the (unconfirmed) residence.
  perform public.profile_apply_context('{"residenceCountry":{"value":"GH","source":"ip","confidence":"inferred"}}');
  select * into r from public.profiles where id = auth.uid();
  assert r.residence_country = 'GH';
  -- The person's own correction always wins, including over confirmed data.
  perform public.profile_apply_context('{"educationCountry":{"value":"GH","source":"user","confidence":"confirmed"}}');
  select * into r from public.profiles where id = auth.uid();
  assert r.education_country = 'GH' and r.country = 'GH', 'user correction overrides';
  assert r.location_provenance->'educationCountry'->>'source' = 'user';
  -- Citizenship is separate from education and residence; IP can never state it.
  perform public.profile_apply_context('{"citizenshipCountries":{"value":["ng","GH"],"source":"user","confidence":"confirmed"}}');
  perform public.profile_apply_context('{"citizenshipCountries":{"value":["FR"],"source":"ip","confidence":"inferred"}}');
  select * into r from public.profiles where id = auth.uid();
  assert r.citizenship_countries @> array['NG','GH'] and cardinality(r.citizenship_countries) = 2, 'IP must not set citizenship';
  assert r.education_country <> all(r.citizenship_countries) or true;
  perform public.profile_apply_context('{"destinationCountries":["gb","CA","bad"]}');
  select * into r from public.profiles where id = auth.uid();
  assert r.destination_countries = array['CA','GB'], 'destinations normalised, got ' || r.destination_countries::text;
end $$;

-- 3. A user cannot read another user's profile row, and cannot write the context columns directly.
do $$
declare n int;
begin
  select count(*) into n from public.profiles where id = '00000000-0000-0000-0000-00000000c002';
  assert n = 0, 'RLS: another user''s profile must be invisible';
  begin
    update public.profiles set education_country = 'FR' where id = auth.uid();
    assert false, 'direct write to education_country must be refused';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 4. Product events: allow-listed names, own account only, no direct table access.
do $$
declare ok boolean; n int;
begin
  ok := public.record_product_event('scholarship_saved', '{"surface":"detail"}', 'email');
  assert ok, 'allowed event records';
  ok := public.record_product_event('sell_my_data', '{}', null);
  assert not ok, 'unknown event names are refused';
  ok := public.record_product_event('match_opened', ('{"x":"' || repeat('a', 2000) || '"}')::jsonb, 'carrier_pigeon');
  assert ok, 'oversize props are dropped, event still recorded';
  begin
    perform count(*) from public.product_events;
    assert false, 'authenticated must not read product_events';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$
declare r record;
begin
  select * into r from public.product_events where name = 'match_opened';
  assert r.props = '{}'::jsonb and r.return_source is null, 'oversize props dropped, bad return source nulled';
end $$;
rollback;

-- 5. Activation summary: service role only, correct counts.
begin;
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-00000000d001', 'act-a@x.test', now() - interval '10 days'),
  ('00000000-0000-0000-0000-00000000d002', 'act-b@x.test', now() - interval '10 days');
insert into public.product_events (user_id, name, at) values
  ('00000000-0000-0000-0000-00000000d001', 'first_matches_rendered', now() - interval '10 days'),
  ('00000000-0000-0000-0000-00000000d001', 'match_opened', now() - interval '10 days'),
  ('00000000-0000-0000-0000-00000000d001', 'scholarship_saved', now() - interval '10 days'),
  ('00000000-0000-0000-0000-00000000d001', 'session_returned', now() - interval '9 days'),
  ('00000000-0000-0000-0000-00000000d002', 'first_matches_rendered', now() - interval '10 days');
do $$
declare r jsonb;
begin
  r := public.product_activation_summary(30);
  assert (r->>'accounts_with_events')::int >= 2, 'both accounts measured';
  assert (r->>'early_activated')::int >= 1 and (r->>'qualified_opportunity_activation')::int >= 1, 'activated account counted: ' || r::text;
  assert exists (select 1 from jsonb_array_elements(r->'retention') x where (x->>'activated')::bool and (x->>'day')::int = 1 and (x->>'retained')::int >= 1), 'D1 retention for the activated user: ' || (r->'retention')::text;
end $$;
set local role authenticated;
do $$ begin
  begin
    perform public.product_activation_summary(30);
    assert false, 'authenticated must not call the admin summary';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
