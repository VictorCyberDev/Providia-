-- Functional + RLS/IDOR test for the twin_events projection (0092).
\set ON_ERROR_STOP on
begin;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'tw-a@x.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'tw-b@x.test');

do $$
declare a uuid := '00000000-0000-0000-0000-0000000000f1'; b uuid := '00000000-0000-0000-0000-0000000000f2'; plan jsonb;
begin
  plan := '[{"setId":"behavioural-interview","questionId":"behavioural-01","competency":"ownership"}]';
  perform public.record_learner_evidence(a, 'ai.llm-fundamentals', 'assessment_passed', 'system', 'course:x@1.0.0', 'x', '1.0.0', 0.9);
  perform public.record_learner_evidence(a, 'ai.prompt-design', 'lesson_completed', 'system', 'course:x@1.0.0#l1', 'x', '1.0.0', 1);
  perform public.record_learner_evidence(b, 'ai.llm-fundamentals', 'assessment_passed', 'system', 'course:y@1.0.0', 'y', '1.0.0', 0.8);
  insert into public.launch_interview_sessions (user_id, kind, plan, status, completed_at) values (a, 'behavioural', plan, 'completed', now());
  insert into public.launch_interview_sessions (user_id, kind, plan) values (a, 'behavioural', plan); -- active: not an event
  insert into public.launch_interview_sessions (user_id, kind, plan, status, completed_at) values (b, 'behavioural', plan, 'completed', now());
end $$;

-- As the table owner (what a migration test sees): both learners' facts exist; lesson-completed evidence and unfinished sessions are not events.
do $$
declare n int;
begin
  select count(*) into n from public.twin_events where kind = 'evidence_recorded' and detail = 'lesson_completed';
  assert n = 0, 'lesson_completed evidence must not be projected, got ' || n;
  select count(*) into n from public.twin_events where kind = 'interview_completed';
  assert n = 2, 'completed interviews only, got ' || n;
  select count(*) into n from public.twin_events where kind = 'evidence_recorded';
  assert n = 2, 'one assessed evidence row each, got ' || n;
  assert not exists (select 1 from public.twin_events where occurred_at is null), 'every event has a recorded timestamp';
end $$;

-- A learner sees only their own events, through RLS on the underlying tables.
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$
declare n int;
begin
  select count(*) into n from public.twin_events;
  assert n = 2, 'learner a sees exactly their own two events, got ' || n;
  assert not exists (select 1 from public.twin_events where user_id <> '00000000-0000-0000-0000-0000000000f1'), 'learner a saw another learner''s event';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f2', true);
do $$
declare n int;
begin
  select count(*) into n from public.twin_events;
  assert n = 2, 'learner b sees exactly their own two events, got ' || n;
  assert not exists (select 1 from public.twin_events where user_id <> '00000000-0000-0000-0000-0000000000f2'), 'learner b saw another learner''s event';
end $$;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare n int;
begin
  select count(*) into n from public.twin_events;
  assert n = 0, 'a session with no user sees nothing, got ' || n;
end $$;
reset role;

-- Anonymous visitors have no access to the view at all, and nobody can write through it.
set local role anon;
do $$ begin
  begin perform 1 from public.twin_events; assert false, 'anon read the view';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
  begin insert into public.twin_events (user_id, kind) values ('00000000-0000-0000-0000-0000000000f1', 'x'); assert false, 'wrote through the view';
  exception when insufficient_privilege or feature_not_supported or object_not_in_prerequisite_state then null; end;
end $$;
reset role;
rollback;
