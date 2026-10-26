-- Functional test for Providia Learn (0050-0053): server-authoritative progress, assessments, completion, certificates.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000c001', 'l1@x.test'), ('00000000-0000-0000-0000-00000000c002', 'l2@x.test');

-- Two versions of one course. Version 1.0.0 has 3 lessons and 10 assessment items; 1.1.0 has the same lessons plus one.
select public.learn_register_course_version('demo-course', '1.0.0', 'hash-demo-course-1-0-0', 'Demo course', array['l1','l2','l3'], array['ai.demo-a','ai.demo-b'], 0.7, false, 10);
select public.learn_register_course_version('demo-course', '1.1.0', 'hash-demo-course-1-1-0', 'Demo course', array['l1','l2','l3','l4'], array['ai.demo-a','ai.demo-b'], 0.7, false, 10);
select public.learn_register_course_version('proj-course', '1.0.0', 'hash-proj-course-1-0-0', 'Project course', array['p1'], array['ai.demo-a'], 0.6, true, 10);

do $$
declare
  a uuid := '00000000-0000-0000-0000-00000000c001'; b uuid := '00000000-0000-0000-0000-00000000c002';
  r jsonb; ok boolean; att jsonb; ans jsonb; cert jsonb; cert2 jsonb; i int; n int;
begin
  -- registering the same version again with different content reports drift and changes nothing
  assert public.learn_register_course_version('demo-course', '1.0.0', 'hash-demo-course-1-0-0', 'Demo course', array['l1','l2','l3'], array['ai.demo-a','ai.demo-b'], 0.7, false, 10) = true, 'same hash is fine';
  assert public.learn_register_course_version('demo-course', '1.0.0', 'DIFFERENT-HASH-1234567', 'Changed', array['l1'], array['ai.demo-a'], 0.6, false, 10) = false, 'drift is reported';
  assert (select count(*) from public.learn_course_versions where slug = 'demo-course' and version = '1.0.0' and title = 'Demo course') = 1, 'snapshot unchanged';
  begin update public.learn_course_versions set title = 'x'; assert false, 'version snapshot updated'; exception when raise_exception then null; end;

  -- cannot issue a certificate (or complete) with nothing done
  begin perform public.learn_issue_certificate(a, 'demo-course', '1.0.0', 'Ada Learner', true, '[]'::jsonb); assert false, 'issued without completion'; exception when raise_exception then
    assert sqlerrm like 'not_complete%', 'wrong error: ' || sqlerrm; end;
  assert (public.learn_verify_completion(a, 'demo-course', '1.0.0') ->> 'complete')::boolean = false, 'not complete';

  -- checkpoint: threshold, best score kept, lesson stays passed
  r := public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l1', 1, 3, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = false, '1/3 does not pass';
  r := public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l1', 2, 3, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = true and (r ->> 'attempts')::int = 2, '2/3 passes on attempt 2';
  r := public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l1', 0, 3, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = true and (r ->> 'best_score')::numeric = 0.6667, 'a later bad attempt cannot un-pass or lower the best score';
  begin perform public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'nope', 3, 3, '[]'::jsonb); assert false, 'unknown lesson accepted'; exception when raise_exception then null; end;
  begin perform public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l1', 4, 3, '[]'::jsonb); assert false, 'correct > total accepted'; exception when raise_exception then null; end;
  begin perform public.learn_record_checkpoint(a, 'demo-course', '9.9.9', 'l1', 3, 3, '[]'::jsonb); assert false, 'unknown version accepted'; exception when raise_exception then null; end;
  begin
    insert into public.learn_lesson_progress (user_id, slug, version, lesson_id, attempts, best_score, passed, first_passed_at) values (a, 'demo-course', '1.0.0', 'l2', 1, 0.1, true, now());
    assert false, 'a passed row below the threshold was stored';
  exception when check_violation then null; end;
  perform public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l2', 3, 3, '[]'::jsonb);
  r := public.learn_record_checkpoint(a, 'demo-course', '1.0.0', 'l3', 3, 3, '[]'::jsonb);
  assert (r ->> 'lessons_passed')::int = 3 and (r ->> 'lessons_total')::int = 3, 'all lessons passed';
  assert (public.learn_verify_completion(a, 'demo-course', '1.0.0') ->> 'lessons_ok')::boolean = true, 'lessons ok';
  assert (public.learn_verify_completion(a, 'demo-course', '1.0.0') ->> 'complete')::boolean = false, 'still needs the assessment';

  -- rate limiting of checkpoint submissions
  ok := true; n := 0;
  for i in 1..60 loop
    begin perform public.learn_record_checkpoint(b, 'demo-course', '1.0.0', 'l1', 1, 3, '[]'::jsonb); n := n + 1;
    exception when raise_exception then ok := false; assert sqlerrm like 'rate_limited%', 'wrong error ' || sqlerrm; exit; end;
  end loop;
  assert ok = false and n = 40, 'the 41st checkpoint submission in the window is refused, got ' || n;

  -- sessions: one session within 30 minutes, resume position moves
  assert public.learn_touch(a, 'demo-course', '1.0.0', 'l2') = true, 'touch for enrolled learner';
  assert public.learn_touch(a, 'demo-course', '1.0.0', 'l3') = true, 'touch again';
  assert (select count(*) from public.learn_learning_sessions where user_id = a) = 1, 'one session';
  assert (select lessons_viewed from public.learn_learning_sessions where user_id = a) = array['l2','l3'], 'lessons recorded';
  assert (select last_lesson_id from public.learn_enrollments where user_id = a and slug = 'demo-course') = 'l3', 'last position';
  update public.learn_learning_sessions set last_active_at = now() - interval '2 hours' where user_id = a;
  perform public.learn_touch(a, 'demo-course', '1.0.0', 'l1');
  assert (select count(*) from public.learn_learning_sessions where user_id = a) = 2, 'a new session after 2 idle hours';
  assert public.learn_touch(a, 'demo-course', '1.0.0', 'ghost') = false, 'unknown lesson is not recorded';

  -- assessment: start, reuse the open attempt, limit, grade once, immutable
  att := public.learn_start_attempt(a, 'demo-course', '1.0.0', 'seedseedseedseedseed', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  assert (att ->> 'reused')::boolean = false, 'new attempt';
  assert (public.learn_start_attempt(a, 'demo-course', '1.0.0', 'otherseedotherseed12', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3) ->> 'attempt_id') = (att ->> 'attempt_id'), 'open attempt is reused, not duplicated';
  begin perform public.learn_start_attempt(a, 'demo-course', '1.0.0', 'seedseedseedseedseed', array['q1','q2'], 3); assert false, 'partial item set accepted'; exception when raise_exception then null; end;
  -- 6 of 10 correct = 0.6 < 0.7 pass mark
  ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', case when g % 2 = 0 then 'ai.demo-a' else 'ai.demo-b' end, 'choice', 1, 'correct', g <= 6)) from generate_series(1, 10) g);
  begin perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, (select jsonb_agg(e) from (select e from jsonb_array_elements(ans) e limit 9) s), '[]'::jsonb); assert false, 'graded a partial answer set'; exception when raise_exception then null; end;
  begin perform public.learn_grade_attempt(b, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb); assert false, 'graded another learner attempt'; exception when raise_exception then
    assert sqlerrm = 'attempt not found', 'wrong error ' || sqlerrm; end;
  r := public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  assert (r ->> 'passed')::boolean = false and (r ->> 'score')::numeric = 0.6, 'graded below the pass mark, got ' || r::text;
  begin perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb); assert false, 'graded twice'; exception when raise_exception then
    assert sqlerrm like 'already_graded%', 'wrong error ' || sqlerrm; end;
  begin update public.learn_assessment_attempts set passed = true, score = 1, correct = 10 where id = (att ->> 'attempt_id')::uuid; assert false, 'graded attempt edited'; exception when raise_exception then null; end;
  begin update public.learn_assessment_answers set correct = true where attempt_id = (att ->> 'attempt_id')::uuid; assert false, 'answers edited'; exception when raise_exception then null; end;
  begin insert into public.learn_assessment_answers (attempt_id, item_id, skill, choice, correct) values ((att ->> 'attempt_id')::uuid, 'qx', 'ai.demo-a', 0, true); assert false, 'answer added to a graded attempt'; exception when raise_exception then null; end;
  assert (public.learn_verify_completion(a, 'demo-course', '1.0.0') ->> 'assessment_ok')::boolean = false, '60% is not a pass at 70%';

  -- second and third attempts allowed, fourth refused (3 per 24 hours)
  for i in 2..3 loop
    att := public.learn_start_attempt(a, 'demo-course', '1.0.0', 'seedseedseedseed' || lpad(i::text, 4, '0'), array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
    -- attempt 3 scores 8/10 and passes
    ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', case when g % 2 = 0 then 'ai.demo-a' else 'ai.demo-b' end, 'choice', 0, 'correct', g <= case when i = 3 then 8 else 5 end)) from generate_series(1, 10) g);
    r := public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  end loop;
  assert (r ->> 'passed')::boolean = true, 'attempt 3 passes at 8/10';
  begin perform public.learn_start_attempt(a, 'demo-course', '1.0.0', 'seedseedseedseed0004', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3); assert false, 'fourth attempt in 24h allowed'; exception when raise_exception then
    assert sqlerrm like 'rate_limited%', 'wrong error ' || sqlerrm; end;

  -- completion and certificate: version bound, idempotent
  r := public.learn_complete_course(a, 'demo-course', '1.0.0');
  assert (r ->> 'complete')::boolean = true and r ? 'completion_id', 'completes at 1.0.0';
  assert (select count(*) from public.learn_course_completions where user_id = a) = 1, 'one completion';
  perform public.learn_complete_course(a, 'demo-course', '1.0.0');
  assert (select count(*) from public.learn_course_completions where user_id = a) = 1, 'completion is idempotent';
  begin perform public.learn_issue_certificate(a, 'demo-course', '1.0.0', 'Ada Learner', false, '[{"skill":"ai.not-in-course","basis":"assessed"}]'::jsonb); assert false, 'foreign skill on a certificate'; exception when raise_exception then null; end;
  begin perform public.learn_issue_certificate(a, 'demo-course', '1.0.0', 'A', false, '[]'::jsonb); assert false, 'one character name accepted'; exception when raise_exception then null; end;
  cert := public.learn_issue_certificate(a, 'demo-course', '1.0.0', 'Ada Learner', false, '[{"skill":"ai.demo-a","basis":"assessed"},{"skill":"ai.demo-b","basis":"covered"}]'::jsonb);
  assert (cert ->> 'created')::boolean = true, 'created';
  assert (cert ->> 'certificate_id') ~ '^PVD-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$', 'id format ' || (cert ->> 'certificate_id');
  cert2 := public.learn_issue_certificate(a, 'demo-course', '1.0.0', 'Someone Else', true, '[]'::jsonb);
  assert (cert2 ->> 'created')::boolean = false and (cert2 ->> 'certificate_id') = (cert ->> 'certificate_id'), 'issuance is idempotent and keeps the first certificate';
  assert (select count(*) from public.learn_course_certificates where user_id = a) = 1, 'a single certificate row';
  assert (select learner_name from public.learn_course_certificates where user_id = a) = 'Ada Learner', 'the first name stays';
  assert (select c.completed_at from public.learn_course_certificates c where c.user_id = a and c.slug = 'demo-course') = (select m.completed_at from public.learn_course_completions m where m.user_id = a and m.slug = 'demo-course'), 'certificate carries the completion date';
  -- version binding: nothing carries over to 1.1.0
  assert (public.learn_verify_completion(a, 'demo-course', '1.1.0') ->> 'complete')::boolean = false, '1.0.0 completion does not complete 1.1.0';
  begin perform public.learn_issue_certificate(a, 'demo-course', '1.1.0', 'Ada Learner', false, '[]'::jsonb); assert false, 'certificate issued for a version not completed'; exception when raise_exception then
    assert sqlerrm like 'not_complete%', 'wrong error ' || sqlerrm; end;
  assert (select version from public.learn_course_certificates where user_id = a) = '1.0.0', 'certificate names the completed version';
  -- certificate rows cannot be edited
  begin update public.learn_course_certificates set course_title = 'Another title'; assert false, 'certificate edited'; exception when raise_exception then null; end;
  begin update public.learn_course_certificates set version = '1.1.0'; assert false, 'certificate version changed'; exception when raise_exception then null; end;
  begin update public.learn_course_certificates set status = 'revoked', revoked_at = now(); assert false, 'revoked without an audit row'; exception when raise_exception then null; end;

  -- public lookup hides the name without consent, shows it with consent
  assert (select learner_name from public.learn_lookup_certificate(cert ->> 'certificate_id')) is null, 'name hidden without consent';
  assert (select count(*) from public.learn_lookup_certificate('PVD-AAAA-AAAA-AAAA')) = 0, 'unknown id finds nothing';
  assert public.learn_set_certificate_consent(b, cert ->> 'certificate_id', true) = false, 'another learner cannot change consent';
  assert public.learn_set_certificate_consent(a, cert ->> 'certificate_id', true) = true, 'owner sets consent';
  assert (select learner_name from public.learn_lookup_certificate(cert ->> 'certificate_id')) = 'Ada Learner', 'name shown with consent';
  perform public.learn_set_certificate_consent(a, cert ->> 'certificate_id', false);
  assert (select learner_name from public.learn_lookup_certificate(cert ->> 'certificate_id')) is null, 'consent can be withdrawn';

  -- revocation is audited
  begin perform public.learn_revoke_certificate(cert ->> 'certificate_id', 'short', 'admin@x.test'); assert false, 'revoked without a real reason'; exception when check_violation then null; end;
  assert public.learn_revoke_certificate(cert ->> 'certificate_id', 'Assessment attempt found to be shared, confirmed by review', 'admin@x.test') = true, 'revoked';
  assert (select status from public.learn_lookup_certificate(cert ->> 'certificate_id')) = 'revoked', 'public status is revoked';
  assert (select count(*) from public.learn_certificate_revocations) = 1, 'one audit row';
  assert (select actor from public.learn_certificate_revocations) = 'admin@x.test', 'actor recorded';
  begin perform public.learn_revoke_certificate(cert ->> 'certificate_id', 'Trying to revoke twice for fun', 'admin@x.test'); assert false, 'double revoke'; exception when raise_exception then
    assert sqlerrm like 'already_revoked%', 'wrong error ' || sqlerrm; end;
  begin update public.learn_course_certificates set status = 'valid', revoked_at = null; assert false, 'reinstated'; exception when check_violation or raise_exception then null; end;
  begin update public.learn_certificate_revocations set reason = 'edited audit reason here'; assert false, 'audit row edited'; exception when raise_exception then null; end;
  assert (select count(*) from public.learn_lookup_certificate(cert ->> 'certificate_id') where status = 'revoked') = 1, 'still verifiable as revoked';

  -- certificate ids are random per certificate (distinct over many mints)
  assert (select count(distinct public.learn_mint_certificate_id()) from generate_series(1, 200)) = 200, 'minted ids collide';

  -- project-required course: needs the accepted project even with lessons and assessment done
  perform public.learn_record_checkpoint(a, 'proj-course', '1.0.0', 'p1', 1, 1, '[]'::jsonb);
  att := public.learn_start_attempt(a, 'proj-course', '1.0.0', 'projseedprojseed1234', array['q1','q2','q3','q4','q5','q6','q7','q8','q9','q10'], 3);
  ans := (select jsonb_agg(jsonb_build_object('item_id', 'q' || g, 'skill', 'ai.demo-a', 'choice', 0, 'correct', true)) from generate_series(1, 10) g);
  perform public.learn_grade_attempt(a, (att ->> 'attempt_id')::uuid, ans, '[]'::jsonb);
  assert (public.learn_verify_completion(a, 'proj-course', '1.0.0', false) ->> 'complete')::boolean = false, 'project required and not accepted';
  begin perform public.learn_issue_certificate(a, 'proj-course', '1.0.0', 'Ada Learner', false, '[]'::jsonb, false); assert false, 'issued without the accepted project'; exception when raise_exception then null; end;
  assert (public.learn_verify_completion(a, 'proj-course', '1.0.0', true) ->> 'complete')::boolean = true, 'complete once the project is accepted';
end $$;

-- ===== a signed-in client: reads only its own rows, writes nothing directly =====
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c002', true);
do $$
declare b uuid := '00000000-0000-0000-0000-00000000c002'; a uuid := '00000000-0000-0000-0000-00000000c001'; n int;
begin
  select count(*) into n from public.learn_lesson_progress where user_id = a; assert n = 0, 'b sees none of a''s progress';
  select count(*) into n from public.learn_lesson_progress; assert n = 1, 'b sees only their own progress row, got ' || n;
  select count(*) into n from public.learn_enrollments where user_id = a; assert n = 0, 'b cannot read a''s enrollment';
  select count(*) into n from public.learn_assessment_attempts where user_id = a; assert n = 0, 'b cannot read a''s attempts';
  select count(*) into n from public.learn_assessment_answers; assert n = 0, 'b cannot read a''s answers';
  select count(*) into n from public.learn_course_completions; assert n = 0, 'b cannot read a''s completion';
  select count(*) into n from public.learn_course_certificates; assert n = 0, 'b cannot read a''s certificate';
  select count(*) into n from public.learn_learning_sessions where user_id = a; assert n = 0, 'b cannot read a''s sessions';
  begin perform 1 from public.learn_certificate_revocations; assert false, 'client read revocations'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.learn_course_versions; assert false, 'client read version snapshots'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_course_completions (user_id, slug, version, assessment_attempt_id, assessment_score) values (b, 'demo-course', '1.0.0', gen_random_uuid(), 1); assert false, 'client inserted a completion'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_course_certificates (certificate_id, user_id, slug, version, completion_id, learner_name, course_title) values ('PVD-AAAA-AAAA-AAAA', b, 'demo-course', '1.0.0', gen_random_uuid(), 'Mallory', 'x'); assert false, 'client inserted a certificate'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_lesson_progress (user_id, slug, version, lesson_id, attempts, best_score, passed, first_passed_at) values (b, 'demo-course', '1.0.0', 'l1', 1, 1, true, now()); assert false, 'client inserted lesson progress'; exception when insufficient_privilege then null; end;
  begin update public.learn_lesson_progress set best_score = 1; assert false, 'client edited progress'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_assessment_attempts (user_id, slug, version, seed, item_ids) values (b, 'demo-course', '1.0.0', 'abcdefghijklmnop', array['q1']); assert false, 'client inserted an attempt'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_enrollments (user_id, slug, version) values (b, 'demo-course', '1.0.0'); assert false, 'client inserted an enrollment'; exception when insufficient_privilege then null; end;
  begin delete from public.learn_lesson_progress; assert false, 'client deleted progress'; exception when insufficient_privilege then null; end;
  begin perform public.learn_record_checkpoint(b, 'demo-course', '1.0.0', 'l1', 3, 3, '[]'::jsonb); assert false, 'client called the checkpoint recorder'; exception when insufficient_privilege then null; end;
  begin perform public.learn_issue_certificate(b, 'demo-course', '1.0.0', 'Mallory', true, '[]'::jsonb); assert false, 'client called the certificate issuer'; exception when insufficient_privilege then null; end;
  begin perform public.learn_grade_attempt(b, gen_random_uuid(), '[]'::jsonb, '[]'::jsonb); assert false, 'client called the grader'; exception when insufficient_privilege then null; end;
  begin perform public.learn_revoke_certificate('PVD-AAAA-AAAA-AAAA', 'client revocation attempt here', 'client'); assert false, 'client called revoke'; exception when insufficient_privilege then null; end;
  begin perform public.learn_lookup_certificate('PVD-AAAA-AAAA-AAAA'); assert false, 'client called the lookup'; exception when insufficient_privilege then null; end;
end $$;

-- anonymous visitors read nothing
set local role anon;
do $$
begin
  begin perform 1 from public.learn_course_certificates; assert false, 'anon read certificates'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.learn_lesson_progress; assert false, 'anon read progress'; exception when insufficient_privilege then null; end;
  begin perform public.learn_lookup_certificate('PVD-AAAA-AAAA-AAAA'); assert false, 'anon called lookup'; exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'learn-core: all expectations held' as result;
