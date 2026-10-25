-- Functional + RLS test for mastery records (0055-0058).
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c1a1', 'learner-a@x.test'),
  ('00000000-0000-0000-0000-00000000c1b2', 'learner-b@x.test'),
  ('00000000-0000-0000-0000-00000000c1c3', 'reviewer@x.test');

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000c1a1'; b uuid := '00000000-0000-0000-0000-00000000c1b2'; rv uuid := '00000000-0000-0000-0000-00000000c1c3';
  s1 uuid; s2 uuid; s3 uuid; r record; n int;
begin
  -- assessment attempts: verdict must agree with the numbers; append-only
  insert into public.mastery_assessment_attempts (user_id, assessment_id, assessment_version, answers, results, score, threshold, passed)
  values (a, 'ai-rag-pipelines-check', '1.0.0', '{}', '{}', 0.5, 0.7, false);
  begin
    insert into public.mastery_assessment_attempts (user_id, assessment_id, assessment_version, answers, results, score, threshold, passed)
    values (a, 'ai-rag-pipelines-check', '1.0.0', '{}', '{}', 0.5, 0.7, true);
    assert false, 'a passing verdict below threshold was stored';
  exception when check_violation then null; end;
  begin update public.mastery_assessment_attempts set score = 1; assert false, 'attempt updated';
  exception when raise_exception then null; end;

  -- first submission
  select id into s1 from public.mastery_create_submission(a, 'project', 'rag-evaluation-report', '1.0.0', '{"document":"v1"}', array['https://example.org/repo'], null, null, null);
  assert s1 is not null, 'first submission created';
  -- replay of identical content returns the same row and does not create another
  select id, created into r from public.mastery_create_submission(a, 'project', 'rag-evaluation-report', '1.0.0', '{"document":"v1"}', array['https://example.org/repo'], null, null, null);
  assert r.id = s1 and r.created = false, 'replay returned the existing submission';
  -- a new revision is blocked until the previous one has a decision
  begin perform public.mastery_create_submission(a, 'project', 'rag-evaluation-report', '1.0.0', '{"document":"v2"}', '{}', null, null, null); assert false, 'resubmitted while evaluating';
  exception when raise_exception then if sqlerrm not like 'resubmission_blocked%' then raise; end if; end;

  -- bad links and cross-user file paths are refused at the table
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash, links) values (a, 'project', 'x', '1.0.0', 1, '{}', repeat('a', 64), array['http://insecure.example']); assert false, 'http link accepted';
  exception when check_violation then null; end;
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash, file_path, file_mime, file_size) values (a, 'project', 'x', '1.0.0', 1, '{}', repeat('b', 64), b::text || '/f.pdf', 'application/pdf', 100); assert false, 'foreign file path accepted';
  exception when check_violation then null; end;
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash, file_path, file_mime, file_size) values (a, 'project', 'x', '1.0.0', 1, '{}', repeat('c', 64), a::text || '/f.exe', 'application/x-msdownload', 100); assert false, 'executable mime accepted';
  exception when check_violation then null; end;

  -- no accepted decision without passed hard checks
  begin
    insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'r', '1.0.0', 'accepted', 'rubric', 1);
    assert false, 'accepted with no deterministic row';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;

  -- deterministic row: hard passed, independent NOT passed
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed, criteria) values (s1, a, 'deterministic', 'r', '1.0.0', true, false, '{"checks":[]}');
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed) values (s1, a, 'deterministic', 'r', '1.0.0', true, true); assert false, 'second deterministic row';
  exception when unique_violation then null; end;
  -- rubric authority needs the independent signal
  begin
    insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'r', '1.0.0', 'accepted', 'rubric', 1);
    assert false, 'AI/rubric-only accept without independent check';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  -- reviewer authority needs a reviewer approval
  begin
    insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'r', '1.0.0', 'accepted', 'reviewer', 1);
    assert false, 'reviewer accept without a reviewer row';
  exception when raise_exception then if sqlerrm not like 'cannot accept%' then raise; end if; end;
  -- a learner cannot be their own reviewer
  begin
    insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version) values (s1, a, 'reviewer', a, 'approve', 'r', '1.0.0');
    assert false, 'self review accepted';
  exception when raise_exception then if sqlerrm not like 'a learner cannot review%' then raise; end if; end;
  -- an evaluation must belong to the submission owner
  begin
    insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version) values (s1, b, 'reviewer', rv, 'approve', 'r', '1.0.0');
    assert false, 'evaluation for the wrong user';
  exception when raise_exception then null; end;
  -- 'accepted' decisions must carry an authority, others must not claim one
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'r', '1.0.0', 'accepted', 1); assert false, 'accepted without authority';
  exception when check_violation then null; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'r', '1.0.0', 'needs_revision', 'rubric', 0.4); assert false, 'non-accepted decision with authority';
  exception when check_violation then null; end;

  -- pending review, then a real reviewer approval accepts with reviewer authority
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'r', '1.0.0', 'pending_review', 0.8);
  assert (select count(*) from public.mastery_review_queue where submission_id = s1) = 1, 'queued for review';
  begin perform public.mastery_create_submission(a, 'project', 'rag-evaluation-report', '1.0.0', '{"document":"v2"}', '{}', null, null, null); assert false, 'resubmitted while pending review';
  exception when raise_exception then if sqlerrm not like 'resubmission_blocked%' then raise; end if; end;
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, reviewer_id, verdict, rubric_id, rubric_version, criteria) values (s1, a, 'reviewer', rv, 'approve', 'r', '1.0.0', '{"c":0.9}');
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (s1, a, 'decision', 'r', '1.0.0', 'accepted', 'reviewer', 0.9);
  assert (select count(*) from public.mastery_review_queue where submission_id = s1) = 0, 'left the queue';
  assert (select count(*) from public.mastery_accepted_artifacts where submission_id = s1 and authority = 'reviewer') = 1, 'appears in the passport read model';
  -- accepted is final, in both directions
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s1, a, 'decision', 'r', '1.0.0', 'needs_revision', 0.1); assert false, 'decision after accepted';
  exception when raise_exception then if sqlerrm not like 'an accepted decision is final%' then raise; end if; end;
  begin perform public.mastery_create_submission(a, 'project', 'rag-evaluation-report', '1.0.0', '{"document":"v2"}', '{}', null, null, null); assert false, 'resubmitted after acceptance';
  exception when raise_exception then if sqlerrm not like 'resubmission_blocked%' then raise; end if; end;
  begin update public.mastery_submissions set content = '{"document":"edited"}' where id = s1; assert false, 'submission edited';
  exception when raise_exception then null; end;
  begin update public.mastery_evaluations set score = 0 where submission_id = s1; assert false, 'evaluation edited';
  exception when raise_exception then null; end;

  -- revisions: needs_revision allows a new revision that links to its parent
  select id into s2 from public.mastery_create_submission(b, 'simulation', 'ai-support-triage-workflow', '1.0.0', '{"s1":{"a":"x"}}', '{}', null, null, null);
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, hard_passed, independent_passed) values (s2, b, 'deterministic', 'r', '1.0.0', false, false);
  insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, score) values (s2, b, 'decision', 'r', '1.0.0', 'needs_revision', 0.2);
  select id, revision_no into r from public.mastery_create_submission(b, 'simulation', 'ai-support-triage-workflow', '1.0.0', '{"s1":{"a":"y"}}', '{}', null, null, null);
  s3 := r.id;
  assert r.revision_no = 2, 'second revision';
  assert (select parent_id from public.mastery_submissions where id = s3) = s2, 'revision links to its parent';
  assert (select count(*) from public.mastery_submissions where id = s2) = 1, 'prior revision still present';

  -- simulation runs: one open run, locked after submit
  insert into public.mastery_simulation_runs (user_id, simulation_id, simulation_version) values (b, 'ai-support-triage-workflow', '1.0.0');
  begin insert into public.mastery_simulation_runs (user_id, simulation_id, simulation_version) values (b, 'ai-support-triage-workflow', '1.0.0'); assert false, 'two open runs';
  exception when unique_violation then null; end;
  update public.mastery_simulation_runs set answers = '{"s1":{"a":"y"}}' where user_id = b;
  update public.mastery_simulation_runs set submission_id = s3, submitted_at = now() where user_id = b;
  begin update public.mastery_simulation_runs set answers = '{}' where user_id = b; assert false, 'submitted run edited';
  exception when raise_exception then null; end;
end $$;

-- RLS: learner b reads only their own rows and cannot write anything directly
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c1b2', true);
do $$
declare b uuid := '00000000-0000-0000-0000-00000000c1b2'; a uuid := '00000000-0000-0000-0000-00000000c1a1';
begin
  assert (select count(*) from public.mastery_submissions) = 2, 'b sees only their two submissions, got ' || (select count(*) from public.mastery_submissions);
  assert (select count(*) from public.mastery_submissions where user_id = a) = 0, 'b cannot see a''s submissions';
  assert (select count(*) from public.mastery_evaluations where user_id = a) = 0, 'b cannot see a''s evaluations';
  assert (select count(*) from public.mastery_assessment_attempts) = 0, 'b has no attempts and sees none of a''s';
  assert (select count(*) from public.mastery_accepted_artifacts) = 0, 'b has no accepted artifacts and sees none of a''s';
  assert (select count(*) from public.mastery_simulation_runs) = 1, 'b sees only their run';
  begin insert into public.mastery_submissions (user_id, task_kind, task_id, task_version, revision_no, content, content_hash) values (b, 'project', 'p', '1.0.0', 1, '{}', repeat('d', 64)); assert false, 'client inserted a submission';
  exception when insufficient_privilege then null; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) select id, b, 'decision', 'r', '1.0.0', 'accepted', 'rubric', 1 from public.mastery_submissions limit 1; assert false, 'client inserted an evaluation';
  exception when insufficient_privilege then null; end;
  begin perform public.mastery_create_submission(b, 'project', 'p', '1.0.0', '{}', '{}', null, null, null); assert false, 'client called the server RPC';
  exception when insufficient_privilege then null; end;
  begin perform count(*) from public.mastery_review_queue; assert false, 'client read the review queue';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c1a1', true);
do $$
begin
  assert (select count(*) from public.mastery_accepted_artifacts) = 1, 'a sees their own accepted artifact';
  assert (select count(*) from public.mastery_evaluations where evaluator_type = 'reviewer') = 0, 'reviewer identity rows are hidden from the learner';
  assert (select count(*) from public.mastery_evaluations where evaluator_type = 'decision') = 2, 'a sees their decisions';
end $$;
rollback;
select 'mastery-proof: all expectations held' as result;
