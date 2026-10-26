-- Functional + RLS/IDOR test for interview practice storage (0062-0064).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000e0a1', 'iv-a@x.test'),
  ('00000000-0000-0000-0000-00000000e0b2', 'iv-b@x.test');

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000e0a1'; b uuid := '00000000-0000-0000-0000-00000000e0b2';
  sa uuid; sb uuid; ra uuid; ra2 uuid; rb uuid; n int; evidence_before int; plan jsonb;
begin
  select count(*) into evidence_before from public.learner_evidence;
  plan := '[{"setId":"rag-engineer","questionId":"rag-engineer-01","competency":"rag"},{"setId":"behavioural-interview","questionId":"behavioural-01","competency":"ownership"}]';

  -- sessions (server writes)
  insert into public.launch_interview_sessions (user_id, kind, role_id, plan) values (a, 'role', 'rag-engineer', plan) returning id into sa;
  insert into public.launch_interview_sessions (user_id, kind, role_id, plan) values (b, 'role', 'rag-engineer', plan) returning id into sb;
  begin insert into public.launch_interview_sessions (user_id, kind, plan) values (a, 'role', plan); assert false, 'a role session without a role';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_sessions (user_id, kind, role_id, plan) values (a, 'behavioural', 'rag-engineer', plan); assert false, 'a non-role session with a role';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_sessions (user_id, kind, plan) values (a, 'behavioural', '[]'); assert false, 'an empty plan';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_sessions (user_id, kind, plan, status) values (a, 'behavioural', plan, 'completed'); assert false, 'completed without a time';
  exception when check_violation then null; end;

  -- responses: owner must match, question must be planned, one per question, immutable
  insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'rag-engineer', 'rag-engineer-01', 'rag', 'My answer about ingestion, retrieval and citations.', 8) returning id into ra;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, b, 'rag-engineer', 'rag-engineer-01', 'rag', 'attached to someone else''s session', 5);
    assert false, 'B attached an answer to A''s session';
  exception when foreign_key_violation or raise_exception then if sqlerrm like 'B attached%' then raise; end if; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'rag-engineer', 'rag-engineer-03', 'rag', 'not in the plan', 4);
    assert false, 'an unplanned question accepted';
  exception when raise_exception then if sqlerrm not like 'launch: the question is not part%' then raise; end if; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'rag-engineer', 'rag-engineer-01', 'rag', 'second answer', 2);
    assert false, 'two answers to one question';
  exception when unique_violation then null; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'rag-engineer', 'rag-engineer-01', 'ownership', 'wrong competency', 2);
    assert false, 'a competency different from the plan';
  exception when unique_violation or raise_exception then null; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'behavioural-interview', 'behavioural-01', 'ownership', '', 0);
    assert false, 'an empty answer';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'behavioural-interview', 'behavioural-01', 'ownership', repeat('x', 8001), 1);
    assert false, 'an oversized answer';
  exception when check_violation then null; end;
  begin update public.launch_interview_responses set answer = 'changed' where id = ra; assert false, 'an answer was edited';
  exception when raise_exception then null; end;
  insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sb, b, 'rag-engineer', 'rag-engineer-01', 'rag', 'B''s answer', 2) returning id into rb;
  insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'behavioural-interview', 'behavioural-01', 'ownership', 'A second planned answer for the behavioural question.', 8) returning id into ra2;

  -- evaluations: the deterministic row carries the number, AI feedback can never carry one
  insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, set_version, score, band, criteria, advisory) values (ra, a, 'deterministic', '1.0.0', '1.0.0', 0.62, 'partial', '{"criteria":[]}', false);
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, score, band, advisory) values (ra, a, 'deterministic', '1.0.0', 0.9, 'thorough', false); assert false, 'two deterministic rows';
  exception when unique_violation then null; end;
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, advisory) values (ra2, a, 'deterministic', '1.0.0', false); assert false, 'a deterministic row without a score';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, score, band, provider, advisory) values (ra, a, 'ai_feedback', '1.0.0', 0.99, 'thorough', 'groq', true); assert false, 'AI feedback carried a score';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, feedback, provider, advisory) values (ra, a, 'ai_feedback', '1.0.0', '{"tip":"x"}', 'groq', false); assert false, 'AI feedback not marked advisory';
  exception when check_violation then null; end;
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, feedback, advisory) values (ra, a, 'ai_feedback', '1.0.0', '{"tip":"x"}', true); assert false, 'AI feedback without a provider';
  exception when check_violation then null; end;
  insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, feedback, provider, advisory) values (ra, a, 'ai_feedback', '1.0.0', '{"tips":["Add a number."]}', 'groq', true);
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, score, band, advisory) values (ra, b, 'deterministic', '1.0.0', 0.5, 'partial', false); assert false, 'B evaluated A''s answer as B';
  exception when foreign_key_violation or unique_violation then null; end;
  begin update public.launch_interview_evaluations set score = 1 where response_id = ra and evaluator = 'deterministic'; assert false, 'an evaluation was edited';
  exception when raise_exception then null; end;
  insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, score, band, advisory) values (rb, b, 'deterministic', '1.0.0', 0.3, 'thin', false);

  -- the session moves forward only, and finished sessions accept nothing more
  update public.launch_interview_sessions set status = 'completed', completed_at = now() where id = sa;
  begin update public.launch_interview_sessions set status = 'active', completed_at = null where id = sa; assert false, 'a finished session reopened';
  exception when raise_exception then null; end;
  begin update public.launch_interview_sessions set plan = '[{"setId":"x","questionId":"y","competency":"z"}]' where id = sb; assert false, 'a plan was rewritten';
  exception when raise_exception then null; end;
  begin insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sa, a, 'behavioural-interview', 'behavioural-01', 'ownership', 'late answer', 2); assert false, 'an answer to a finished session';
  exception when unique_violation or raise_exception then null; end;

  -- practice never touches the evidence ledger
  assert (select count(*) from public.learner_evidence) = evidence_before, 'interview practice wrote skill evidence';

  -- the progress view lists deterministic points only
  assert (select count(*) from public.launch_interview_progress where user_id = a) = 1, 'one deterministic point for A (not the AI row, not unevaluated answers)';
  assert (select score from public.launch_interview_progress where user_id = a) = 0.62, 'the point carries the deterministic score';
end $$;

-- ---------------- RLS / IDOR as the learners ----------------
do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000e0a1'; b uuid := '00000000-0000-0000-0000-00000000e0b2';
  sa uuid; ra uuid; n int;
begin
  select id into sa from public.launch_interview_sessions where user_id = a;
  select id into ra from public.launch_interview_responses where user_id = a and question_id = 'rag-engineer-01';

  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  assert (select count(*) from public.launch_interview_sessions) = 1, 'A sees their own session only';
  assert (select count(*) from public.launch_interview_responses) = 2, 'A sees their own answers only';
  assert (select count(*) from public.launch_interview_evaluations) = 2, 'A sees their own evaluations only';
  assert (select count(*) from public.launch_interview_progress) = 1, 'A sees their own progress only';
  -- a learner cannot write authoritative rows
  begin insert into public.launch_interview_sessions (user_id, kind, plan) values (a, 'behavioural', '[{"setId":"s","questionId":"q","competency":"c"}]'); assert false, 'a learner created a session';
  exception when insufficient_privilege then null; end;
  begin insert into public.launch_interview_evaluations (response_id, user_id, evaluator, eval_version, score, band, advisory) values (ra, a, 'deterministic', '1.0.0', 1, 'thorough', false); assert false, 'a learner wrote an evaluation';
  exception when insufficient_privilege then null; end;
  begin update public.launch_interview_evaluations set score = 1; assert false, 'a learner edited an evaluation';
  exception when insufficient_privilege then null; end;
  begin update public.launch_interview_responses set answer = 'x'; assert false, 'a learner edited an answer';
  exception when insufficient_privilege then null; end;
  reset role;

  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;
  assert (select count(*) from public.launch_interview_sessions where id = sa) = 0, 'B cannot see A''s session by id';
  assert (select count(*) from public.launch_interview_responses where id = ra) = 0, 'B cannot see A''s answer by id';
  assert (select count(*) from public.launch_interview_evaluations where response_id = ra) = 0, 'B cannot see A''s evaluation by id';
  assert (select count(*) from public.launch_interview_progress where user_id = a) = 0, 'B cannot see A''s progress through the view';
  delete from public.launch_interview_sessions where id = sa;
  get diagnostics n = row_count;
  assert n = 0, 'B deleted A''s session';
  reset role;
  assert (select count(*) from public.launch_interview_sessions where id = sa) = 1, 'A''s session is intact';

  set local role anon;
  begin perform 1 from public.launch_interview_sessions; assert false, 'anon read sessions';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.launch_interview_progress; assert false, 'anon read progress';
  exception when insufficient_privilege then null; end;
  reset role;

  -- a learner can erase their own practice data; answers and evaluations go with it
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  delete from public.launch_interview_sessions where id = sa;
  get diagnostics n = row_count;
  assert n = 1, 'A erased their session';
  reset role;
  assert (select count(*) from public.launch_interview_responses where user_id = a) = 0, 'answers erased with the session';
  assert (select count(*) from public.launch_interview_evaluations where user_id = a) = 0, 'evaluations erased with the session';
  assert (select count(*) from public.launch_interview_responses where user_id = b) = 1, 'B''s data untouched';
end $$;

-- the migrations themselves never reference the evidence ledger
do $$
declare def text;
begin
  select string_agg(pg_get_functiondef(p.oid), E'\n') into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'launch\_%';
  assert def is not null and def !~* 'learner_evidence|record_learner_evidence|declare_skill', 'a launch function touches the evidence ledger';
end $$;
rollback;
