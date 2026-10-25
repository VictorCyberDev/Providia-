-- Bridge test (0054, 0059): course projects as mastery tasks, the learn_accepted_projects view, version binding, and the certificate flow.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000b1a01', 'bridge-a@x.test'),
  ('00000000-0000-0000-0000-0000000b1b02', 'bridge-b@x.test'),
  ('00000000-0000-0000-0000-0000000b1c03', 'bridge-reviewer@x.test');

-- a project-required course in two versions
select public.learn_register_course_version('bridge-course', '1.0.0', 'hash-bridge-course-1-0-0', 'Bridge course', array['l1'], array['ai.bridge-a'], 0.6, true, 10);
select public.learn_register_course_version('bridge-course', '1.1.0', 'hash-bridge-course-1-1-0', 'Bridge course', array['l1'], array['ai.bridge-a'], 0.6, true, 10);

do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000b1a01'; b uuid := '00000000-0000-0000-0000-0000000b1b02'; rv uuid := '00000000-0000-0000-0000-0000000b1c03';
  s1 uuid; s2 uuid; s3 uuid; att jsonb; ans jsonb; proj boolean; cert jsonb; n int; r record;
begin
  -- the seam exists and is empty before anything is accepted
  assert (select count(*) from public.learn_accepted_projects) = 0, 'view starts empty';

  -- the task kinds are accepted, others are not
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash) values (a, 'certificate', 'x', '1.0.0', 1, '{}', repeat('e', 64)); assert false, 'unknown kind';
  exception when check_violation then null; end;
  -- a course task id must carry the version it was submitted for
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash) values (a, 'course_project', 'bridge-course', '1.0.0', 1, '{}', repeat('f', 64)); assert false, 'course task id without a version';
  exception when check_violation then null; end;
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash) values (a, 'course_project', 'bridge-course-1-1-0', '1.0.0', 1, '{}', repeat('f', 64)); assert false, 'task id and version disagree';
  exception when check_violation then null; end;

  -- learner a: lessons passed, assessment passed, project NOT yet accepted -> incomplete, no certificate
  perform public.learn_record_checkpoint(a, 'bridge-course', '1.0.0', 'l1', 1, 1, '[]'::jsonb);
  att := public.learn_start_attempt(a, 'bridge-course', '1.0.0', 'bridgeseedbridge12345', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', 'ai.bridge-a', 'choice', 0, 'correct', true)) from generate_series(1, 10) g);
  perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  proj := exists (select 1 from public.learn_accepted_projects where user_id = a and course_slug = 'bridge-course' and course_version = '1.0.0');
  assert proj = false, 'no accepted project yet';
  assert (public.learn_verify_completion(a, 'bridge-course', '1.0.0', proj) ->> 'complete')::boolean = false, 'incomplete without the accepted project';
  begin perform public.learn_issue_certificate(a, 'bridge-course', '1.0.0', 'Ada Learner', false, '[]'::jsonb, proj); assert false, 'certificate without the accepted project';
  exception when raise_exception then if sqlerrm not like 'not_complete%' then raise; end if; end;

  -- submit the course project for 1.0.0
  select id into s1 from public.mastery_create_submission(a, 'course_project', 'bridge-course-1-0-0', '1.0.0', '{"deliverables":{"d1":"one","d2":"two"}}', '{}', null, null, null);
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed, criteria) values (s1, a, 'deterministic', 'course-project-bridge-course', '1.0.0', true, false, '{"checks":[]}');
  -- a course rubric has no independent check, so rubric authority is impossible
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-bridge-course', '1.0.0', 'accepted', 'rubric', 0.9); assert false, 'AI/rubric-only accept';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'course-project-bridge-course', '1.0.0', 'pending_review', 0.8);
  assert (select count(*) from public.learn_accepted_projects) = 0, 'pending review is not accepted';
  assert (select count(*) from public.mastery_review_queue where submission_id = s1) = 1, 'queued for a reviewer';
  -- the learner cannot approve their own project
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version) values (s1, a, 'reviewer', a, 'approve', 'course-project-bridge-course', '1.0.0'); assert false, 'self review';
  exception when raise_exception then if sqlerrm not like 'a learner cannot review%' then raise; end if; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-bridge-course', '1.0.0', 'accepted', 'reviewer', 0.9); assert false, 'reviewer decision without a reviewer';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  assert (select count(*) from public.learn_accepted_projects) = 0, 'still not accepted';

  -- a real reviewer approves
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version, criteria) values (s1, a, 'reviewer', rv, 'approve', 'course-project-bridge-course', '1.0.0', '{"scores":{}}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'course-project-bridge-course', '1.0.0', 'accepted', 'reviewer', 0.9);
  select * into r from public.learn_accepted_projects where user_id = a;
  assert r.course_slug = 'bridge-course' and r.course_version = '1.0.0' and r.submission_id = s1 and r.authority = 'reviewer', 'view row is version-bound and names the authority';
  assert (select count(*) from public.learn_accepted_projects) = 1, 'exactly one accepted project';

  -- completion now holds, the certificate issues, and issuing again is idempotent
  proj := exists (select 1 from public.learn_accepted_projects where user_id = a and course_slug = 'bridge-course' and course_version = '1.0.0');
  assert proj = true, 'accepted for 1.0.0';
  assert (public.learn_verify_completion(a, 'bridge-course', '1.0.0', proj) ->> 'complete')::boolean = true, 'complete once accepted';
  cert := public.learn_issue_certificate(a, 'bridge-course', '1.0.0', 'Ada Learner', false, '[{"skill":"ai.bridge-a","basis":"covered"}]'::jsonb, proj);
  assert (cert ->> 'created')::boolean = true, 'certificate issued';
  assert (public.learn_issue_certificate(a, 'bridge-course', '1.0.0', 'Ada Learner', false, '[]'::jsonb, proj) ->> 'created')::boolean = false, 'idempotent';

  -- version binding: accepted for 1.0.0 counts for nothing in 1.1.0
  assert not exists (select 1 from public.learn_accepted_projects where user_id = a and course_version = '1.1.0'), 'nothing for 1.1.0';
  proj := exists (select 1 from public.learn_accepted_projects where user_id = a and course_slug = 'bridge-course' and course_version = '1.1.0');
  perform public.learn_record_checkpoint(a, 'bridge-course', '1.1.0', 'l1', 1, 1, '[]'::jsonb);
  att := public.learn_start_attempt(a, 'bridge-course', '1.1.0', 'bridgeseedbridge99999', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  assert (public.learn_verify_completion(a, 'bridge-course', '1.1.0', proj) ->> 'complete')::boolean = false, '1.1.0 incomplete: the 1.0.0 project does not carry over';
  -- the 1.1.0 submission is a separate task id, so it is NOT blocked by the earlier acceptance
  select id into s2 from public.mastery_create_submission(a, 'course_project', 'bridge-course-1-1-0', '1.1.0', '{"deliverables":{"d1":"one","d2":"two"}}', '{}', null, null, null);
  assert s2 <> s1, 'a new version accepts a new submission even with identical text';

  -- learner b: a different learner's acceptance never leaks across users
  assert not exists (select 1 from public.learn_accepted_projects where user_id = b), 'b has none';
  -- a course simulation acceptance is not a project acceptance
  select id into s3 from public.mastery_create_submission(b, 'course_simulation', 'bridge-course-1-0-0', '1.0.0', '{"tasks":{"t1":"x"}}', '{}', null, null, null);
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed, criteria) values (s3, b, 'deterministic', 'course-simulation-bridge-course', '1.0.0', true, false, '{"checks":[]}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version, criteria) values (s3, b, 'reviewer', rv, 'approve', 'course-simulation-bridge-course', '1.0.0', '{"scores":{}}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s3, b, 'decision', 'course-simulation-bridge-course', '1.0.0', 'accepted', 'reviewer', 0.8);
  assert not exists (select 1 from public.learn_accepted_projects where user_id = b), 'an accepted simulation is not an accepted project';
  assert (select count(*) from public.mastery_accepted_artifacts where user_id = b and task_kind = 'course_simulation') = 1, 'but it is Passport proof';
end $$;

-- clients cannot read the seam or write around it
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000b1a01', true);
do $$
begin
  begin perform 1 from public.learn_accepted_projects; assert false, 'client read the learn seam';
  exception when insufficient_privilege then null; end;
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash) values ('00000000-0000-0000-0000-0000000b1a01', 'course_project', 'bridge-course-1-0-0', '1.0.0', 9, '{}', repeat('9', 64)); assert false, 'client inserted a course submission';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
