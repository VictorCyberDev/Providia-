-- Functional test for the learner evidence ledger (0045).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@x.test'), ('00000000-0000-0000-0000-0000000000b2', 'b@x.test');
do $$
declare a uuid := '00000000-0000-0000-0000-0000000000a1'; b uuid := '00000000-0000-0000-0000-0000000000b2'; id1 uuid; id2 uuid;
begin
  id1 := public.record_learner_evidence(a, 'ai.llm-fundamentals', 'assessment_passed', 'system', 'course:x@1.0.0', 'x', '1.0.0', 0.9);
  assert id1 is not null, 'first write succeeds';
  id2 := public.record_learner_evidence(a, 'ai.llm-fundamentals', 'assessment_passed', 'system', 'course:x@1.0.0', 'x', '1.0.0', 0.9);
  assert id2 is null, 'identical evidence is not written twice';
  -- authority must match the kind
  begin perform public.record_learner_evidence(a, 'ai.llm-fundamentals', 'project_accepted', 'system', 'p1'); assert false, 'system cannot accept a project';
  exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.llm-fundamentals', 'assessment_passed', 'learner', 'p2'); assert false, 'learner cannot pass an assessment';
  exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.llm-fundamentals', 'self_declared', 'learner', 'p3'); assert false, 'self declaration via the server recorder';
  exception when raise_exception then null; end;
  begin perform public.record_learner_evidence(a, 'Bad Skill', 'assessment_passed', 'system', 'p4'); assert false, 'bad skill id accepted';
  exception when check_violation then null; end;
  -- append-only
  begin update public.learner_evidence set score = 1; assert false, 'update allowed';
  exception when raise_exception then null; end;
  assert (select count(*) from public.learner_evidence where user_id = a) = 1, 'one row for a';
end $$;

-- a learner can declare a skill for themselves, and only reads their own rows
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', true);
do $$
declare n int;
begin
  perform public.declare_skill('ai.prompt-design');
  perform public.declare_skill('ai.prompt-design');
  select count(*) into n from public.learner_evidence;
  assert n = 1, 'b sees only their own single self declaration, got ' || n;
  begin insert into public.learner_evidence (user_id, skill, kind, authority) values ('00000000-0000-0000-0000-0000000000b2', 'ai.prompt-design', 'assessment_passed', 'system'); assert false, 'direct client insert allowed';
  exception when insufficient_privilege then null; end;
  begin perform public.record_learner_evidence('00000000-0000-0000-0000-0000000000b2', 'ai.prompt-design', 'assessment_passed', 'system', 'z'); assert false, 'client called the server recorder';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'learner_evidence: all expectations held' as result;
