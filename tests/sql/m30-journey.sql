-- M30 learner journey on a real (rehearsal) database: the invariants of steps 2, 13 to 22 and 30 that the DATABASE enforces,
-- told as one learner's story in journey order, each forbidden shortcut attempted and refused by SQL itself:
--   a client-set completed flag, a self-accepted project, AI/rubric-only acceptance, a forged evidence authority, a direct certificate,
--   a certificate before completion, an edited evaluation or certificate, another learner's data.
-- The in-memory twin of the same story (real application code over fake stores) is tests/unit/m30-journey.spec.ts.
-- Rolls back everything it creates.
\set ON_ERROR_STOP on
begin;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
insert into auth.users (id, email) values
  ('30000000-0000-4000-8000-0000000000a1', 'm30-learner@x.test'),
  ('30000000-0000-4000-8000-0000000000b2', 'm30-other@x.test'),
  ('30000000-0000-4000-8000-0000000000c3', 'm30-reviewer@x.test');

-- a project-required course, two lessons, two skills
select public.learn_register_course_version('m30-course', '1.0.0', 'hash-m30-course-1-0-0', 'M30 course', array['l1','l2'], array['ai.agent-architecture','ai.function-calling'], 0.7, true, 10);

-- ═══ STEP 2: the learner chooses a primary goal through the goal function, under RLS ═══
set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-0000000000a1', true);
do $$
declare g uuid;
begin
  g := public.save_career_goal('ai-agent-engineer', 'entry', 'Lagos', 12, null, null, false);
  assert (select is_primary from public.career_goals where id = g), 'the first goal becomes the primary goal';
  begin insert into public.career_goals (user_id, role_id, is_primary) values ('30000000-0000-4000-8000-0000000000b2', 'ai-agent-engineer', true); assert false, 'a goal written for someone else';
  exception when insufficient_privilege or check_violation or with_check_option_violation then null; end;
end $$;
reset role;

do $$
declare
  a uuid := '30000000-0000-4000-8000-0000000000a1'; b uuid := '30000000-0000-4000-8000-0000000000b2'; rv uuid := '30000000-0000-4000-8000-0000000000c3';
  att jsonb; ans jsonb; r jsonb; cert jsonb; s1 uuid; s_bad uuid; proj boolean; goal uuid; n int;
begin
  -- ═══ STEP 5: an empty ledger, and forged authority is refused by the database ═══
  assert (select count(*) from public.learner_evidence where user_id = a) = 0, 'the ledger starts empty';
  begin perform public.record_learner_evidence(a, 'ai.agent-architecture', 'assessment_passed', 'learner', 'forged-1'); assert false, 'a learner vouched for an assessment';
  exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.agent-architecture', 'project_accepted', 'system', 'forged-2'); assert false, 'the system vouched for a project';
  exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.agent-architecture', 'simulation_passed', 'learner', 'forged-3'); assert false, 'a learner vouched for a simulation';
  exception when check_violation then null; end;

  -- ═══ STEP 13: lessons and checkpoints create progress, never evidence ═══
  r := public.learn_record_checkpoint(a, 'm30-course', '1.0.0', 'l1', 1, 3, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = false, 'a failed checkpoint is not a pass';
  perform public.learn_record_checkpoint(a, 'm30-course', '1.0.0', 'l1', 3, 3, '[]'::jsonb);
  perform public.learn_record_checkpoint(a, 'm30-course', '1.0.0', 'l2', 3, 3, '[]'::jsonb);
  assert (select count(*) from public.learner_evidence where user_id = a) = 0, 'learning progress wrote no evidence: the application records lesson_completed through the ledger function, never a side effect';
  begin insert into public.learn_lesson_progress (user_id, slug, version, lesson_id, attempts, best_score, passed, first_passed_at) values (a, 'm30-course', '1.0.0', 'l2', 1, 0.1, true, now()); assert false, 'a client-set passed flag below the threshold';
  exception when unique_violation or check_violation then null; end;
  -- the application then records Learn's evidence through the one ledger function
  assert public.record_learner_evidence(a, 'ai.agent-architecture', 'lesson_completed', 'system', 'learn:m30-course@1.0.0:lessons', 'm30-course', '1.0.0', 1) is not null, 'lesson_completed recorded with authority system';
  assert public.record_learner_evidence(a, 'ai.agent-architecture', 'lesson_completed', 'system', 'learn:m30-course@1.0.0:lessons', 'm30-course', '1.0.0', 1) is null, 'and never twice';

  -- ═══ STEP 14: the assessment is graded by the database from stored answers ═══
  att := public.learn_start_attempt(a, 'm30-course', '1.0.0', 'm30seedm30seedm30seed', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', case when g % 2 = 0 then 'ai.agent-architecture' else 'ai.function-calling' end, 'choice', 1, 'correct', g <= 4)) from generate_series(1, 10) g);
  r := public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = false, '4 of 10 does not pass at 70%';
  assert (public.learn_verify_completion(a, 'm30-course', '1.0.0', false) ->> 'assessment_ok')::boolean = false, 'and completion says so';
  begin perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb); assert false, 'a graded attempt was graded again';
  exception when raise_exception then null; end;
  begin update public.learn_assessment_attempts set passed = true, score = 1, correct = 10 where id = (att ->> 'attempt_id')::uuid; assert false, 'a client-set passed flag on an attempt';
  exception when raise_exception then null; end;
  att := public.learn_start_attempt(a, 'm30-course', '1.0.0', 'm30seed2m30seed2m30seed2', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', case when g % 2 = 0 then 'ai.agent-architecture' else 'ai.function-calling' end, 'choice', 0, 'correct', true)) from generate_series(1, 10) g);
  r := public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = true, 'a full-mark attempt passes';
  perform public.record_learner_evidence(a, 'ai.agent-architecture', 'assessment_passed', 'system', 'learn:m30-course@1.0.0:assessment', 'm30-course', '1.0.0', 1);
  perform public.record_learner_evidence(a, 'ai.function-calling', 'assessment_passed', 'system', 'learn:m30-course@1.0.0:assessment', 'm30-course', '1.0.0', 1);

  -- ═══ before the project: not complete, and no certificate by any door ═══
  proj := exists (select 1 from public.learn_accepted_projects where user_id = a and course_slug = 'm30-course' and course_version = '1.0.0');
  assert proj = false, 'no accepted project yet';
  assert (public.learn_verify_completion(a, 'm30-course', '1.0.0', proj) ->> 'complete')::boolean = false, 'lessons and assessment alone do not complete a project-required course';
  begin perform public.learn_issue_certificate(a, 'm30-course', '1.0.0', 'Ada Learner', false, '[]'::jsonb, proj); assert false, 'a certificate before completion';
  exception when raise_exception then if sqlerrm not like 'not_complete%' then raise; end if; end;
  begin insert into public.learn_course_certificates (certificate_id, user_id, slug, version, completion_id, learner_name, course_title) values ('PVD-AAAA-AAAA-AAAA', a, 'm30-course', '1.0.0', gen_random_uuid(), 'Ada Learner', 'M30 course'); assert false, 'a certificate inserted directly';
  exception when foreign_key_violation or not_null_violation or check_violation then null; end;
  begin insert into public.learn_course_completions (user_id, slug, version, assessment_attempt_id, assessment_score) values (a, 'm30-course', '1.0.0', gen_random_uuid(), 1); assert false, 'a completion inserted directly';
  exception when foreign_key_violation then null; end;
  assert (select count(*) from public.learn_course_certificates where user_id = a) = 0 and (select count(*) from public.learn_course_completions where user_id = a) = 0, 'nothing was issued or completed';

  -- ═══ STEP 15: the project: deterministic checks, AI proposal, reviewer decision ═══
  select id into s_bad from public.mastery_create_submission(a, 'course_project', 'm30-course-1-0-0', '1.0.0', '{"deliverables":{"d1":"thin"}}', '{}', null, null, null);
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed, criteria) values (s_bad, a, 'deterministic', 'course-project-m30-course', '1.0.0', false, false, '{"checks":[{"id":"min-words","passed":false}]}');
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s_bad, a, 'decision', 'course-project-m30-course', '1.0.0', 'accepted', 'reviewer', 1); assert false, 'accepted with failed hard checks';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s_bad, a, 'decision', 'course-project-m30-course', '1.0.0', 'needs_revision', 0.1);
  select id into s1 from public.mastery_create_submission(a, 'course_project', 'm30-course-1-0-0', '1.0.0', '{"deliverables":{"d1":"a complete first deliverable","d2":"a complete second deliverable"}}', '{}', null, null, null);
  assert (select revision_no from public.mastery_submissions where id = s1) = 2 and (select parent_id from public.mastery_submissions where id = s1) = s_bad, 'the revision links to the one that needed revision';
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed, criteria) values (s1, a, 'deterministic', 'course-project-m30-course', '1.0.0', true, false, '{"checks":[]}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, evaluator_ref, criteria, feedback) values (s1, a, 'ai_proposal', 'course-project-m30-course', '1.0.0', 'fake-judge', '{"scores":{"c1":0.95}}', '{}');
  -- AI/rubric-only acceptance: the strongest AI proposal in the world, no independent check -> refused by the database
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-m30-course', '1.0.0', 'accepted', 'rubric', 1); assert false, 'AI/rubric-only acceptance';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  -- self-accepted: the learner as their own reviewer, and reviewer authority without any reviewer row
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version) values (s1, a, 'reviewer', a, 'approve', 'course-project-m30-course', '1.0.0'); assert false, 'self review';
  exception when raise_exception then if sqlerrm not like 'a learner cannot review%' then raise; end if; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-m30-course', '1.0.0', 'accepted', 'reviewer', 1); assert false, 'reviewer authority with no reviewer';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'course-project-m30-course', '1.0.0', 'pending_review', 0.9);
  assert (select count(*) from public.mastery_review_queue where submission_id = s1) = 1, 'it waits in the reviewer queue';
  assert (select count(*) from public.learn_accepted_projects where user_id = a) = 0, 'and the Learn seam still says not accepted';
  assert (select count(*) from public.learner_evidence where user_id = a and kind = 'project_accepted') = 0, 'no project evidence exists while it waits';
  -- a person who is not the learner approves
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version, criteria) values (s1, a, 'reviewer', rv, 'approve', 'course-project-m30-course', '1.0.0', '{"scores":{"c1":0.85}}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-m30-course', '1.0.0', 'accepted', 'reviewer', 0.85);
  perform public.record_learner_evidence(a, 'ai.agent-architecture', 'project_accepted', 'reviewer', 'submission:' || s1, 'm30-course', '1.0.0', 0.85);
  assert (select authority from public.learner_evidence where user_id = a and kind = 'project_accepted') = 'reviewer', 'project_accepted carries reviewer authority';

  -- ═══ STEP 17: every evaluation is recorded append-only ═══
  assert (select array_agg(evaluator_type order by created_at, id) from public.mastery_evaluations where submission_id = s1) = array['deterministic','ai_proposal','decision','reviewer','decision'], 'the evaluation trail, in order';
  begin update public.mastery_evaluations set score = 0 where submission_id = s1; assert false, 'an evaluation edited';
  exception when raise_exception then null; end;
  assert not has_table_privilege('service_role', 'public.mastery_evaluations', 'delete') and not has_table_privilege('service_role', 'public.mastery_evaluations', 'update'), 'the application role can neither delete nor update an evaluation';
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'course-project-m30-course', '1.0.0', 'rejected', 0); assert false, 'a decision after acceptance';
  exception when raise_exception then if sqlerrm not like 'an accepted decision is final%' then raise; end if; end;
  begin update public.mastery_submissions set content = '{"edited":true}' where id = s1; assert false, 'a submission edited after the fact';
  exception when raise_exception then null; end;
  begin update public.learner_evidence set authority = 'learner'; assert false, 'evidence edited';
  exception when raise_exception then null; end;
  assert not has_table_privilege('service_role', 'public.learner_evidence', 'delete') and not has_table_privilege('service_role', 'public.learner_evidence', 'update'), 'the application role can neither delete nor update evidence';

  -- ═══ STEP 19: the accepted artifact is in the Passport read model, and only accepted work ═══
  assert (select count(*) from public.mastery_accepted_artifacts where user_id = a and submission_id = s1 and authority = 'reviewer') = 1, 'the accepted project is Proof of skill';
  assert not exists (select 1 from public.mastery_accepted_artifacts where submission_id = s_bad), 'a submission that needed revision is not';

  -- ═══ STEPS 20 and 21: complete only now, certificate only now ═══
  proj := exists (select 1 from public.learn_accepted_projects where user_id = a and course_slug = 'm30-course' and course_version = '1.0.0');
  assert proj, 'the Learn seam reads the accepted project, version-bound';
  assert (public.learn_verify_completion(a, 'm30-course', '1.0.0', proj) ->> 'complete')::boolean = true, 'every requirement holds';
  assert (public.learn_complete_course(a, 'm30-course', '1.0.0', proj) ->> 'complete')::boolean, 'the completion row is written by the database function';
  cert := public.learn_issue_certificate(a, 'm30-course', '1.0.0', 'Ada Learner', false, '[{"skill":"ai.agent-architecture","basis":"assessed"},{"skill":"ai.function-calling","basis":"assessed"}]'::jsonb, proj);
  assert (cert ->> 'created')::boolean, 'the certificate is issued now';
  assert (select version from public.learn_course_certificates where certificate_id = cert ->> 'certificate_id') = '1.0.0', 'it names the course version';
  -- public verification without private fields unless consented
  assert (select learner_name from public.learn_lookup_certificate(cert ->> 'certificate_id')) is null, 'the name is hidden without consent';
  assert (select course_version from public.learn_lookup_certificate(cert ->> 'certificate_id')) = '1.0.0', 'the verification names course and version';
  assert public.learn_set_certificate_consent(b, cert ->> 'certificate_id', true) = false, 'another learner cannot publish the name';
  assert public.learn_set_certificate_consent(a, cert ->> 'certificate_id', true) = true, 'the owner can publish the name';
  assert (select learner_name from public.learn_lookup_certificate(cert ->> 'certificate_id')) = 'Ada Learner', 'and then it is shown';
  begin update public.learn_course_certificates set course_title = 'Changed'; assert false, 'a certificate edited';
  exception when raise_exception then null; end;
  assert (public.learn_verify_completion(a, 'm30-course', '1.0.0', false) ->> 'complete')::boolean = false, 'the project flag is an application input: a caller that passes false gets "incomplete" (a caller that passes true is trusted: service role only, see docs/ACCEPTANCE_M30.md)';
  assert (public.learn_verify_completion(b, 'm30-course', '1.0.0', true) ->> 'complete')::boolean = false, 'another learner is not complete, whatever flag is passed, because lessons and assessment are read from their own rows';

  -- ═══ STEP 22: the career snapshot is recomputed and stored; unchanged state is not stored twice ═══
  select id into goal from public.career_goals where user_id = a and is_primary;
  assert public.record_career_snapshot(a, goal, 'ai-agent-engineer', 'Missing Skill', 0, 0, 14, 14, 'learn', 'ai.python-for-ai', '{"ai.agent-architecture":"unknown"}', '1.0.0', 'm30-hash-aaaaaaaaaaaaaaaa') is not null, 'the first snapshot';
  assert public.record_career_snapshot(a, goal, 'ai-agent-engineer', 'Missing Skill', 0, 0, 14, 14, 'learn', 'ai.python-for-ai', '{"ai.agent-architecture":"unknown"}', '1.0.0', 'm30-hash-aaaaaaaaaaaaaaaa') is null, 'the same state is not stored twice';
  assert public.record_career_snapshot(a, goal, 'ai-agent-engineer', 'Missing Skill', 10, 0, 13, 13, 'learn', 'ai.function-calling', '{"ai.agent-architecture":"demonstrated"}', '1.0.0', 'm30-hash-bbbbbbbbbbbbbbbb') is not null, 'a changed state is appended';
  begin perform public.record_career_snapshot(b, goal, 'ai-agent-engineer', 'Ready', 100, 1, 0, 0, 'apply', null, '{}', '1.0.0', 'm30-hash-cccccccccccccccc'); assert false, 'a snapshot for another learner''s goal';
  exception when raise_exception then null; end;
  begin update public.career_snapshots set coverage = 100; assert false, 'a snapshot edited';
  exception when raise_exception then null; end;

  -- ═══ STEP 30: practising an interview creates no skill evidence ═══
  n := (select count(*) from public.learner_evidence where user_id = a);
  insert into public.launch_interview_sessions (user_id, kind, role_id, plan, status, completed_at) values (a, 'role', 'ai-agent-engineer', '[{"setId":"ai-agent-engineer","questionId":"q1","competency":"c"}]', 'completed', now());
  assert (select count(*) from public.learner_evidence where user_id = a) = n, 'an interview session is not evidence';
  assert exists (select 1 from public.twin_events where user_id = a and kind = 'interview_completed' and occurred_at is not null), 'it is a dated event for the Twin (a recorded timestamp, not an inference)';
  assert exists (select 1 from public.twin_events where user_id = a and kind = 'evidence_recorded' and detail = 'project_accepted' and occurred_at is not null), 'and so is the accepted project';
  assert not exists (select 1 from public.twin_events where user_id = a and kind = 'evidence_recorded' and detail = 'lesson_completed'), 'lesson-completed evidence is not projected as a change';
end $$;

-- ═══ every shortcut from a SIGNED-IN CLIENT: the browser can write none of it ═══
set local role authenticated;
select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-0000000000b2', true);
do $$
declare a uuid := '30000000-0000-4000-8000-0000000000a1'; b uuid := '30000000-0000-4000-8000-0000000000b2'; n int;
begin
  select count(*) into n from public.learner_evidence; assert n = 0, 'the other learner reads none of the ledger, got ' || n;
  select count(*) into n from public.mastery_submissions; assert n = 0, 'nor any submission, got ' || n;
  select count(*) into n from public.mastery_evaluations; assert n = 0, 'nor any evaluation, got ' || n;
  select count(*) into n from public.learn_course_certificates; assert n = 0, 'nor any certificate, got ' || n;
  select count(*) into n from public.career_snapshots; assert n = 0, 'nor any snapshot, got ' || n;
  begin insert into public.learner_evidence (user_id, skill, kind, authority) values (b, 'ai.agent-architecture', 'project_accepted', 'reviewer'); assert false, 'a client wrote evidence';
  exception when insufficient_privilege then null; end;
  begin perform public.record_learner_evidence(b, 'ai.agent-architecture', 'project_accepted', 'reviewer', 'x'); assert false, 'a client called the recorder';
  exception when insufficient_privilege then null; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) select id, user_id, 'decision', 'r', '1.0.0', 'accepted', 'reviewer', 1 from public.mastery_submissions limit 1; exception when insufficient_privilege then null; end;
  begin perform public.learn_issue_certificate(b, 'm30-course', '1.0.0', 'Mallory', true, '[]'::jsonb, true); assert false, 'a client issued a certificate';
  exception when insufficient_privilege then null; end;
  begin perform public.learn_complete_course(b, 'm30-course', '1.0.0', true); assert false, 'a client completed a course with a self-asserted project';
  exception when insufficient_privilege then null; end;
  begin perform public.learn_verify_completion(b, 'm30-course', '1.0.0', true); assert false, 'a client called the completion verifier';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.learn_accepted_projects; assert false, 'a client read the seam';
  exception when insufficient_privilege then null; end;
  begin update public.learn_course_certificates set status = 'valid'; assert false, 'a client edited certificates';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
select 'm30-journey: the database enforces every forbidden shortcut of the journey' as result;
