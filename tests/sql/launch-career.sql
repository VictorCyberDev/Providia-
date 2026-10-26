-- Functional + RLS test for career opportunities and launch profiles (0060, 0061).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000d0a1', 'launch-a@x.test'),
  ('00000000-0000-0000-0000-00000000d0b2', 'launch-b@x.test');

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000d0a1'; b uuid := '00000000-0000-0000-0000-00000000d0b2';
  cyc text; r record; n int; kind text;
begin
  -- new kinds are accepted by the programme vocabulary, derived from title or stated explicitly
  insert into public.collected_opportunities (slug, status, record, official_key, title_key, deadline) values (
    'acme-software-apprenticeship-2027', 'live',
    jsonb_build_object('title', 'Acme Software Apprenticeship 2027', 'provider', 'Acme Corp', 'officialUrl', 'https://acme.example/apprentice', 'lastVerified', '2026-10-20',
      'career', jsonb_build_object(
        'roleIds', jsonb_build_array('llm-application-engineer'),
        'skills', jsonb_build_object('state', 'known', 'value', jsonb_build_array(jsonb_build_object('skill', 'ai.python-for-ai', 'level', 'practised', 'strength', 'hard'))),
        'workAuthorization', jsonb_build_object('state', 'known', 'value', jsonb_build_object('mode', 'restricted', 'countries', jsonb_build_array('GB'))),
        'location', jsonb_build_object('state', 'unknown'),
        'compensation', jsonb_build_object('state', 'known', 'value', jsonb_build_object('paid', true)),
        'statedSkillsText', 'Comfortable with Python.')),
    'acme.example/apprentice', 'acme software apprenticeship', '2027-01-31');
  select domain_cycle_id into cyc from public.collected_opportunities where slug = 'acme-software-apprenticeship-2027';
  assert cyc is not null, 'the M2 domain sync still ran';
  select p.kind into kind from public.opportunity_cycles c join public.opportunity_programmes p on p.id = c.programme_id where c.id = cyc;
  assert kind = 'apprenticeship', 'kind derived from the title: ' || coalesce(kind, 'null');

  select * into r from public.opportunity_career_requirements where cycle_id = cyc;
  assert found, 'career requirements were stored on the cycle';
  assert r.skills ->> 'state' = 'known' and r.work_authorization ->> 'state' = 'known' and r.compensation ->> 'state' = 'known', 'stated facts are known';
  assert r.location ->> 'state' = 'unknown' and r.languages ->> 'state' = 'unknown' and r.degree ->> 'state' = 'unknown' and r.experience ->> 'state' = 'unknown', 'unstated facts stay unknown, never defaulted';
  assert r.role_ids = array['llm-application-engineer'] and r.invalid_fields = '{}', 'roles kept, nothing invalid';

  -- explicit kind 'job' is accepted
  insert into public.collected_opportunities (slug, status, record, official_key, title_key, deadline) values (
    'acme-data-analyst-2027', 'live',
    jsonb_build_object('title', 'Acme Data Analyst 2027', 'provider', 'Acme Corp', 'officialUrl', 'https://acme.example/analyst', 'lastVerified', '2026-10-20', 'domain', jsonb_build_object('kind', 'job')),
    'acme.example/analyst', 'acme data analyst', '2027-01-31');
  select p.kind into kind from public.collected_opportunities o join public.opportunity_cycles c on c.id = o.domain_cycle_id join public.opportunity_programmes p on p.id = c.programme_id where o.slug = 'acme-data-analyst-2027';
  assert kind = 'job', 'explicit job kind accepted: ' || coalesce(kind, 'null');
  assert (select count(*) from public.opportunity_career_requirements where cycle_id = (select domain_cycle_id from public.collected_opportunities where slug = 'acme-data-analyst-2027')) = 0, 'no career block, no row (all unknown by absence)';

  -- a malformed field becomes unknown and is reported; it never raises and never blocks the collector
  update public.collected_opportunities set record = jsonb_set(record, '{career,location}', '{"state":"known"}'::jsonb) where slug = 'acme-software-apprenticeship-2027';
  select * into r from public.opportunity_career_requirements where cycle_id = cyc;
  assert r.location ->> 'state' = 'unknown' and 'location' = any (r.invalid_fields), 'known without a value is stored as unknown and listed as invalid';
  assert r.skills ->> 'state' = 'known', 'valid fields survive a bad sibling';

  -- bad skill content is stored as unknown skills and reported
  update public.collected_opportunities set record = jsonb_set(record, '{career,skills}', '{"state":"known","value":[{"skill":"ai.python-for-ai","level":"practised","strength":"maybe"}]}'::jsonb) where slug = 'acme-software-apprenticeship-2027';
  select * into r from public.opportunity_career_requirements where cycle_id = cyc;
  assert r.skills ->> 'state' = 'unknown' and 'skills' = any (r.invalid_fields), 'a skill with an invented strength is not stored as known';
  assert r.work_authorization ->> 'state' = 'known', 'other facts kept';

  -- the table itself refuses anything but known-with-value or unknown
  begin update public.opportunity_career_requirements set location = '{"state":"known","value":null}' where cycle_id = cyc; assert false, 'known null accepted';
  exception when check_violation then null; end;
  begin update public.opportunity_career_requirements set degree = '{"state":"maybe"}' where cycle_id = cyc; assert false, 'bad state accepted';
  exception when check_violation then null; end;
  begin update public.opportunity_career_requirements set experience = '{"state":"unknown","value":3}' where cycle_id = cyc; assert false, 'unknown carrying a value accepted';
  exception when check_violation then null; end;
  begin update public.opportunity_career_requirements set skills = '{"state":"known","value":[{"skill":"python","level":"assessed","strength":"hard"}]}' where cycle_id = cyc; assert false, 'bad skill id accepted';
  exception when check_violation then null; end;

  -- removing the career block removes the row: nothing stale is left claiming facts
  update public.collected_opportunities set record = record - 'career' where slug = 'acme-software-apprenticeship-2027';
  assert not exists (select 1 from public.opportunity_career_requirements where cycle_id = cyc), 'row removed with the block';

  -- server only: no client can read or write career requirements
  update public.collected_opportunities set record = jsonb_set(record, '{career}', '{"roleIds":[]}'::jsonb) where slug = 'acme-software-apprenticeship-2027';
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  begin select count(*) into n from public.opportunity_career_requirements; assert false, 'authenticated read career requirements';
  exception when insufficient_privilege then null; end;
  begin insert into public.opportunity_career_requirements (cycle_id) values ('cycle:x'); assert false, 'authenticated wrote career requirements';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin select count(*) into n from public.opportunity_career_requirements; assert false, 'anon read career requirements';
  exception when insufficient_privilege then null; end;
  reset role;

  -- the collector path is never blocked by a broken career block
  insert into public.collected_opportunities (slug, status, record, official_key, title_key, deadline) values (
    'acme-broken-career-2027', 'live', jsonb_build_object('title', 'Acme Broken Internship 2027', 'provider', 'Acme Corp', 'officialUrl', 'https://acme.example/broken', 'career', '"not an object"'::jsonb),
    'acme.example/broken', 'acme broken internship', '2027-01-31');
  assert exists (select 1 from public.collected_opportunities where slug = 'acme-broken-career-2027'), 'collector row stored despite a bad career block';
end $$;

-- ---------------- launch_profiles: RLS and IDOR ----------------
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000d0a1'; b uuid := '00000000-0000-0000-0000-00000000d0b2'; n int;
begin
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  insert into public.launch_profiles (user_id, right_to_work, languages, experience_months, completed_degree) values (a, array['NG','GB'], '[{"language":"en","level":"native"}]', 14, 'undergraduate');
  insert into public.launch_profiles (user_id, right_to_work) values (a, null) on conflict (user_id) do update set right_to_work = excluded.right_to_work;
  assert (select right_to_work is null from public.launch_profiles where user_id = a), 'null (not said) is kept distinct';
  update public.launch_profiles set right_to_work = '{}' where user_id = a;
  assert (select right_to_work = '{}'::text[] from public.launch_profiles where user_id = a), 'empty (said none) is kept distinct from null';

  -- cannot create or take over someone else's row
  begin insert into public.launch_profiles (user_id, right_to_work) values (b, array['NG']); assert false, 'inserted a row for another learner';
  exception when insufficient_privilege or check_violation then null; end;
  begin update public.launch_profiles set user_id = b where user_id = a; assert false, 'moved a row to another learner';
  exception when insufficient_privilege or check_violation then null; end;

  -- shape constraints
  begin update public.launch_profiles set right_to_work = array['ng'] where user_id = a; assert false, 'lower-case country accepted';
  exception when check_violation then null; end;
  begin update public.launch_profiles set experience_months = 9000 where user_id = a; assert false, 'absurd experience accepted';
  exception when check_violation then null; end;
  begin update public.launch_profiles set completed_degree = 'phd-ish' where user_id = a; assert false, 'bad degree accepted';
  exception when check_violation then null; end;
  begin update public.launch_profiles set work_modes = array['office'] where user_id = a; assert false, 'bad work mode accepted';
  exception when check_violation then null; end;
  reset role;

  -- another learner sees and changes nothing of A's
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;
  assert (select count(*) from public.launch_profiles) = 0, 'B sees no profile of A';
  update public.launch_profiles set experience_months = 0 where user_id = a;
  get diagnostics n = row_count;
  assert n = 0, 'B updated A''s profile';
  delete from public.launch_profiles where user_id = a;
  get diagnostics n = row_count;
  assert n = 0, 'B deleted A''s profile';
  reset role;
  assert (select count(*) from public.launch_profiles where user_id = a) = 1, 'A''s row is intact';

  -- anon has no access at all
  set local role anon;
  begin perform 1 from public.launch_profiles; assert false, 'anon read profiles';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
