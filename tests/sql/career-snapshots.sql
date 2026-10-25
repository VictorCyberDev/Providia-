-- Functional + RLS test for career_snapshots (0046) and the goal functions (0047).
\set ON_ERROR_STOP on
begin;
-- The local stub schema does not give `authenticated` the access Supabase does; mimic it inside this rolled-back transaction.
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c@x.test'), ('00000000-0000-0000-0000-0000000000d2', 'd@x.test');

-- A goal as learner c (through the real function, with RLS applying).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
declare g1 uuid; g2 uuid; g1b uuid; n int;
begin
  g1 := public.save_career_goal('ai-automation-specialist', 'entry', 'Nigeria', 12, 'remote', 'evenings only', false);
  assert (select is_primary from public.career_goals where id = g1), 'first goal becomes primary';
  g2 := public.save_career_goal('llm-application-engineer', null, null, null, null, null, false);
  assert not (select is_primary from public.career_goals where id = g2), 'second goal is not primary by default';
  g1b := public.save_career_goal('ai-automation-specialist', 'junior', null, 6, null, null, false);
  assert g1b = g1, 'saving the same role updates the same active goal';
  assert (select seniority from public.career_goals where id = g1) = 'junior', 'goal fields updated';
  perform public.set_primary_career_goal(g2);
  select count(*) into n from public.career_goals where is_primary and archived_at is null;
  assert n = 1, 'exactly one primary after switching, got ' || n;
  assert (select is_primary from public.career_goals where id = g2), 'g2 is now primary';
  perform public.archive_career_goal(g2);
  select count(*) into n from public.career_goals where is_primary and archived_at is null;
  assert n = 1, 'archiving the primary promotes another active goal, got ' || n;
  assert (select is_primary from public.career_goals where id = g1), 'g1 promoted';
  begin perform public.set_primary_career_goal(g2); assert false, 'archived goal made primary';
  exception when raise_exception then null; end;
  begin update public.career_goals set is_primary = true where id = g1; update public.career_goals set is_primary = true, archived_at = null where id = g2; assert false, 'two primaries or revived archived primary';
  exception when unique_violation or check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '', true);
reset role;

-- Learner d cannot see or change c's goals through the functions or directly.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
declare cg uuid; n int;
begin
  select count(*) into n from public.career_goals;
  assert n = 0, 'd sees none of c goals, got ' || n;
  reset role;
  select id into cg from public.career_goals where user_id = '00000000-0000-0000-0000-0000000000c1' and is_primary;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
  begin perform public.set_primary_career_goal(cg); assert false, 'd changed c goal'; exception when raise_exception then null; end;
  begin perform public.archive_career_goal(cg); assert false, 'd archived c goal'; exception when raise_exception then null; end;
  update public.career_goals set seniority = 'senior' where id = cg;
  get diagnostics n = row_count;
  assert n = 0, 'd updated c goal directly';
  begin insert into public.career_goals (user_id, role_id) values ('00000000-0000-0000-0000-0000000000c1', 'x-role'); assert false, 'd inserted a goal for c';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Snapshots: server-only writes, dedupe, append-only, own-read.
do $$
declare c uuid := '00000000-0000-0000-0000-0000000000c1'; d uuid := '00000000-0000-0000-0000-0000000000d2'; g uuid; s1 uuid; s2 uuid; s3 uuid;
begin
  select id into g from public.career_goals where user_id = c and is_primary;
  s1 := public.record_career_snapshot(c, g, 'ai-automation-specialist', 'Missing Skill', 5, 0, 12, 12, 'learn', 'ai.automation-workflow-design', '{"ai.guardrails":"unknown"}', '1.0.0', 'hash-aaaaaaaaaaaaaaaa');
  assert s1 is not null, 'first snapshot written';
  s2 := public.record_career_snapshot(c, g, 'ai-automation-specialist', 'Missing Skill', 5, 0, 12, 12, 'learn', 'ai.automation-workflow-design', '{"ai.guardrails":"unknown"}', '1.0.0', 'hash-aaaaaaaaaaaaaaaa');
  assert s2 is null, 'identical state is not appended again';
  s3 := public.record_career_snapshot(c, g, 'ai-automation-specialist', 'Building', 20, 1, 11, 10, 'learn', 'ai.automation-workflow-design', '{"ai.guardrails":"learning"}', '1.0.0', 'hash-bbbbbbbbbbbbbbbb');
  assert s3 is not null, 'changed state appended';
  begin perform public.record_career_snapshot(d, g, 'ai-automation-specialist', 'Building', 20, 1, 11, 10, 'learn', null, '{}', '1.0.0', 'hash-cccccccccccccccc'); assert false, 'snapshot for another user goal';
  exception when raise_exception then null; end;
  begin update public.career_snapshots set coverage = 100; assert false, 'snapshot updated';
  exception when raise_exception then null; end;
  begin perform public.record_career_snapshot(c, g, 'ai-automation-specialist', 'Bogus', 20, 1, 11, 10, 'learn', null, '{}', '1.0.0', 'hash-dddddddddddddddd'); assert false, 'bad label accepted';
  exception when check_violation then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
declare n int;
begin
  select count(*) into n from public.career_snapshots;
  assert n = 2, 'c reads own two snapshots, got ' || n;
  begin insert into public.career_snapshots (user_id, goal_id, role_id, label, coverage, met_count, gap_count, unknown_count, nba_kind, framework_version, state_hash)
    select user_id, goal_id, role_id, label, 100, 0, 0, 0, 'apply', '1.0.0', 'forged-hash-forged-hash' from public.career_snapshots limit 1;
    assert false, 'client inserted a snapshot';
  exception when insufficient_privilege then null; end;
  begin perform public.record_career_snapshot('00000000-0000-0000-0000-0000000000c1', gen_random_uuid(), 'x', 'Ready', 100, 1, 0, 0, 'apply', null, '{}', '1', 'hash-eeeeeeeeeeeeeeee'); assert false, 'client called the server recorder';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d2', true);
do $$
declare n int;
begin
  select count(*) into n from public.career_snapshots;
  assert n = 0, 'd sees none of c snapshots, got ' || n;
end $$;
reset role;
rollback;
select 'career_snapshots and goal functions: all expectations held' as result;
