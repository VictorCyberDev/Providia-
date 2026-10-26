-- Adversarial SQL tests for the evidence, learning, mastery, career and launch tables (security review, docs/SECURITY_REVIEW_EVIDENCE.md).
-- Runs as the database owner and switches to the `authenticated` / `anon` roles the way PostgREST does.
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000005a1', 'sa@x.test'), ('00000000-0000-0000-0000-0000000005b2', 'sb@x.test');
-- Supabase lets API roles call auth.uid(); the rehearsal stub schema needs the same grant (rolled back with the transaction).
grant usage on schema auth to anon, authenticated;
\o /dev/null

-- ------------------------------------------------------------------------------------------------------------------------------
-- Catalogue checks: every function and view reachable by a client is intended to be, and pinned.
-- ------------------------------------------------------------------------------------------------------------------------------
do $$
declare f record; bad text := ''; allow text[] := array[
  -- reviewed and intentionally callable by a signed-in learner (each derives the learner from auth.uid(), never from an argument)
  'ai_take', 'ai_take_draft', 'ai_take_feature', 'ai_take_letter', 'cancel_account_deletion', 'claim_letterhead', 'claim_referral',
  'declare_skill', 'my_letterhead_quota', 'my_plan', 'my_referral_progress', 'request_account_deletion', 'request_letterhead'];
begin
  for f in select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.proconfig, has_function_privilege('anon', p.oid, 'EXECUTE') as a, has_function_privilege('authenticated', p.oid, 'EXECUTE') as u
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef loop
    if f.a then bad := bad || format(' [anon can execute SECURITY DEFINER %s(%s)]', f.proname, f.args); end if;
    if f.u and not (f.proname = any (allow)) then bad := bad || format(' [authenticated can execute unreviewed SECURITY DEFINER %s(%s); review it, then add it to the allow list]', f.proname, f.args); end if;
    if f.proconfig is null or not exists (select 1 from unnest(f.proconfig) c where c like 'search_path=%') then bad := bad || format(' [SECURITY DEFINER %s(%s) has no pinned search_path]', f.proname, f.args); end if;
  end loop;
  assert bad = '', 'function grants: ' || bad;
end $$;

do $$
declare r record; bad text := '';
begin
  -- no view a client can read may run with the owner's rights (it would bypass the row level security of its tables)
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v' and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))
             and coalesce(c.reloptions::text, '') not like '%security_invoker=true%' loop
    bad := bad || ' ' || r.relname;
  end loop;
  assert bad = '', 'views readable by clients without security_invoker:' || bad;
  -- every table of the evidence/learn/mastery/career/launch/twin families has row level security
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
             and (c.relname like 'learn\_%' or c.relname like 'mastery\_%' or c.relname like 'launch\_%' or c.relname like 'career\_%' or c.relname like 'learner\_%' or c.relname like 'twin\_%' or c.relname like 'opportunity\_career%') loop
    bad := bad || ' ' || r.relname;
  end loop;
  assert bad = '', 'tables without row level security:' || bad;
  -- anonymous visitors can read nothing in those families
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v')
             and (c.relname like 'learn\_%' or c.relname like 'mastery\_%' or c.relname like 'launch\_%' or c.relname like 'career\_%' or c.relname like 'learner\_%' or c.relname like 'twin\_%')
             and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('anon', c.oid, 'INSERT') or has_table_privilege('anon', c.oid, 'UPDATE') or has_table_privilege('anon', c.oid, 'DELETE')) loop
    bad := bad || ' ' || r.relname;
  end loop;
  assert bad = '', 'anon has privileges on:' || bad;
  -- internal-only relations are closed to signed-in clients as well
  for r in select unnest(array['learn_rate_events', 'launch_rate_events', 'learn_course_versions', 'learn_certificate_revocations', 'mastery_review_queue', 'learn_accepted_projects']) as t loop
    assert not has_table_privilege('authenticated', 'public.' || r.t, 'SELECT'), r.t || ' must not be readable by clients';
  end loop;
end $$;

-- ------------------------------------------------------------------------------------------------------------------------------
-- Seed learner A with rows in every family, as the server would.
-- ------------------------------------------------------------------------------------------------------------------------------
select public.learn_register_course_version('sec-course', '1.0.0', 'hash-sec-course-1-0-0', 'Sec course', array['l1'], array['ai.sec-a'], 0.7, false, 2);
select public.record_learner_evidence('00000000-0000-0000-0000-0000000005a1', 'ai.sec-a', 'assessment_passed', 'system', 'seed', 'sec-course', '1.0.0', 0.9);
insert into public.career_goals (user_id, role_id, is_primary) values ('00000000-0000-0000-0000-0000000005a1', 'sec-role', true);
select public.learn_enroll('00000000-0000-0000-0000-0000000005a1', 'sec-course', '1.0.0');
select public.learn_record_checkpoint('00000000-0000-0000-0000-0000000005a1', 'sec-course', '1.0.0', 'l1', 2, 2, '[]'::jsonb);
select public.learn_start_attempt('00000000-0000-0000-0000-0000000005a1', 'sec-course', '1.0.0', 'seedseedseedseed00', array['i1', 'i2'], 3);
select public.mastery_record_attempt('00000000-0000-0000-0000-0000000005a1', 'sec-assessment', '1.0.0', '{}'::jsonb, '[]'::jsonb, 0.5, 0.7, false, 5);
select * from public.mastery_create_submission('00000000-0000-0000-0000-0000000005a1', 'project', 'sec-task', '1.0.0', '{"document":"seed"}'::jsonb, '{}', null, null, null);
insert into public.launch_profiles (user_id, experience_months) values ('00000000-0000-0000-0000-0000000005a1', 12);
insert into public.launch_interview_sessions (id, user_id, kind, plan) values ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005a1', 'behavioural', '[{"setId":"s","questionId":"q","competency":"c"}]'::jsonb);
insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values ('00000000-0000-0000-0000-0000000005c1', '00000000-0000-0000-0000-0000000005a1', 's', 'q', 'c', 'my private answer', 3);

\o
-- ------------------------------------------------------------------------------------------------------------------------------
-- IDOR at the data layer: learner B, straight through the API roles, sees and changes nothing of A's.
-- ------------------------------------------------------------------------------------------------------------------------------
set local role authenticated;
\o /dev/null
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005b2', true);
\o
do $$
declare a uuid := '00000000-0000-0000-0000-0000000005a1'; b uuid := '00000000-0000-0000-0000-0000000005b2'; t text; n bigint; k int;
begin
  foreach t in array array['learner_evidence', 'career_goals', 'career_snapshots', 'learn_enrollments', 'learn_lesson_progress', 'learn_learning_sessions', 'learn_assessment_attempts', 'learn_course_completions',
    'learn_course_certificates', 'mastery_assessment_attempts', 'mastery_submissions', 'mastery_evaluations', 'mastery_simulation_runs', 'launch_profiles', 'launch_interview_sessions',
    'launch_interview_responses', 'launch_interview_evaluations', 'twin_events', 'mastery_latest_decision', 'mastery_accepted_artifacts', 'launch_interview_progress'] loop
    execute format('select count(*) from public.%I where user_id = $1', t) into n using a;
    assert n = 0, 'learner B can read ' || n || ' of learner A rows in ' || t;
  end loop;
  select count(*) into n from public.learn_assessment_answers;
  assert n = 0, 'B can read assessment answers';

  -- cannot write evidence, progress, completion, certificates, attempts or submissions directly
  begin insert into public.learner_evidence (user_id, skill, kind, authority) values (b, 'ai.sec-a', 'project_accepted', 'reviewer'); assert false, 'B wrote reviewer evidence'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_lesson_progress (user_id, slug, version, lesson_id, attempts, best_score, passed, first_passed_at) values (b, 'sec-course', '1.0.0', 'l1', 1, 1, true, now()); assert false, 'B marked a lesson complete'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_course_completions (user_id, slug, version, assessment_attempt_id, assessment_score) values (b, 'sec-course', '1.0.0', gen_random_uuid(), 1); assert false, 'B completed a course'; exception when insufficient_privilege then null; end;
  begin insert into public.learn_course_certificates (certificate_id, user_id, slug, version, completion_id, learner_name, course_title, completed_at) values ('PVD-AAAA-BBBB-CCCC', b, 'sec-course', '1.0.0', gen_random_uuid(), 'Bee', 't', now()); assert false, 'B minted a certificate'; exception when insufficient_privilege then null; end;
  begin insert into public.mastery_assessment_attempts (user_id, assessment_id, assessment_version, answers, results, score, threshold, passed) values (b, 'sec-assessment', '1.0.0', '{}', '[]', 1, 0.7, true); assert false, 'B recorded a passed attempt'; exception when insufficient_privilege then null; end;
  begin insert into public.mastery_evaluations (submission_id, user_id, evaluator_type, rubric_id, rubric_version, outcome, authority, score) values (gen_random_uuid(), b, 'decision', 'r', '1.0.0', 'accepted', 'reviewer', 1); assert false, 'B accepted work'; exception when insufficient_privilege then null; end;
  begin insert into public.launch_interview_sessions (user_id, kind, plan) values (b, 'behavioural', '[{"setId":"s","questionId":"q","competency":"c"}]'); assert false, 'B inserted a session directly'; exception when insufficient_privilege then null; end;
  begin insert into public.launch_rate_events (user_id, kind) values (b, 'answer'); assert false, 'B wrote the rate ledger'; exception when insufficient_privilege then null; end;

  -- cannot call the server-side functions that write or reveal private state
  begin perform public.learn_grade_attempt(a, gen_random_uuid(), '[]'::jsonb, '[]'::jsonb); assert false, 'B called learn_grade_attempt'; exception when insufficient_privilege then null; end;
  begin perform public.learn_issue_certificate(b, 'sec-course', '1.0.0', 'Bee Learner', true, '[]'::jsonb); assert false, 'B called learn_issue_certificate'; exception when insufficient_privilege then null; end;
  begin perform public.learn_lookup_certificate('PVD-AAAA-BBBB-CCCC'); assert false, 'B called learn_lookup_certificate'; exception when insufficient_privilege then null; end;
  begin perform public.learn_revoke_certificate('PVD-AAAA-BBBB-CCCC', 'a reason long enough', 'b'); assert false, 'B revoked a certificate'; exception when insufficient_privilege then null; end;
  begin perform public.learn_record_checkpoint(b, 'sec-course', '1.0.0', 'l1', 2, 2, '[]'::jsonb); assert false, 'B called learn_record_checkpoint'; exception when insufficient_privilege then null; end;
  begin perform public.mastery_create_submission(b, 'project', 'sec-task', '1.0.0', '{"document":"b"}', '{}', null, null, null); assert false, 'B called mastery_create_submission'; exception when insufficient_privilege then null; end;
  begin perform public.mastery_record_attempt(b, 'sec-assessment', '1.0.0', '{}', '[]', 1, 0.7, true, 5); assert false, 'B called mastery_record_attempt'; exception when insufficient_privilege then null; end;
  begin perform public.record_career_snapshot(b, gen_random_uuid(), 'r', 'Ready', 100, 1, 0, 0, 'learn', null, '{}', 'v', 'abcdefabcdefabcdefabcdef'); assert false, 'B called record_career_snapshot'; exception when insufficient_privilege then null; end;
  begin perform public.provenance_apply_correction(1, 1, 1, 'x', 'y'); assert false, 'B applied a correction'; exception when insufficient_privilege then null; end;

  -- another learner's goal is untouchable, whichever way it is addressed
  update public.career_goals set archived_at = now(), is_primary = false where user_id = a;
  get diagnostics k = row_count;
  assert k = 0, 'B archived A''s goal by update';
  begin perform public.set_primary_career_goal((select id from public.career_goals limit 1)); assert false, 'goal of another learner found'; exception when raise_exception then null; end;
  delete from public.launch_interview_sessions where user_id = a;
  get diagnostics k = row_count;
  assert k = 0, 'B deleted A''s practice session';
  begin update public.career_goals set user_id = a where user_id = b; exception when others then null; end;
end $$;
reset role;

-- anonymous visitors: nothing at all
set local role anon;
do $$
begin
  begin perform count(*) from public.learner_evidence; assert false, 'anon read the ledger'; exception when insufficient_privilege then null; end;
  begin perform public.declare_skill('ai.x'); assert false, 'anon declared a skill'; exception when insufficient_privilege then null; end;
  begin perform public.learn_lookup_certificate('PVD-AAAA-BBBB-CCCC'); assert false, 'anon looked up a certificate'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- ------------------------------------------------------------------------------------------------------------------------------
-- S-01: deleting your own practice sessions does not reset the practice limits.
-- ------------------------------------------------------------------------------------------------------------------------------
do $$
declare a uuid := '00000000-0000-0000-0000-0000000005a1'; sid uuid; n bigint;
begin
  for i in 1..3 loop
    insert into public.launch_interview_sessions (user_id, kind, plan) values (a, 'behavioural', '[{"setId":"s","questionId":"q","competency":"c"}]'::jsonb) returning id into sid;
    insert into public.launch_interview_responses (session_id, user_id, set_id, question_id, competency, answer, word_count) values (sid, a, 's', 'q', 'c', 'answer ' || i, 2);
  end loop;
  select count(*) into n from public.launch_rate_events where user_id = a and kind = 'session' and at > now() - interval '1 day';
  assert n = 4, 'the ledger counts every session started (seed + 3), got ' || n;
  select count(*) into n from public.launch_rate_events where user_id = a and kind = 'answer' and at > now() - interval '1 day';
  assert n = 4, 'the ledger counts every answer given (seed + 3), got ' || n;
end $$;
set local role authenticated;
\o /dev/null
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005a1', true);
\o
delete from public.launch_interview_sessions where user_id = '00000000-0000-0000-0000-0000000005a1';
reset role;
do $$
declare a uuid := '00000000-0000-0000-0000-0000000005a1'; n bigint;
begin
  assert (select count(*) from public.launch_interview_sessions where user_id = a) = 0, 'the learner can erase their own practice data';
  assert (select count(*) from public.launch_interview_responses where user_id = a) = 0, 'and the answers go with it';
  select count(*) into n from public.launch_rate_events where user_id = a and kind = 'session' and at > now() - interval '1 day';
  assert n = 4, 'deleting sessions must not lower the session count used for the daily limit, got ' || n;
  select count(*) into n from public.launch_rate_events where user_id = a and kind = 'answer' and at > now() - interval '1 day';
  assert n = 4, 'deleting answers must not lower the answer count used for the daily limit, got ' || n;
end $$;

-- ------------------------------------------------------------------------------------------------------------------------------
-- S-02: mastery assessment attempts and submissions are limited inside the database.
-- ------------------------------------------------------------------------------------------------------------------------------
do $$
declare b uuid := '00000000-0000-0000-0000-0000000005b2'; i int; ok int := 0; blocked int := 0;
begin
  for i in 1..8 loop
    begin
      perform public.mastery_record_attempt(b, 'limit-assessment', '1.0.0', '{}'::jsonb, '[]'::jsonb, 0.1, 0.7, false, 5);
      ok := ok + 1;
    exception when raise_exception then
      assert sqlerrm like 'rate_limited%', 'unexpected error ' || sqlerrm;
      blocked := blocked + 1;
    end;
  end loop;
  assert ok = 5 and blocked = 3, 'five attempts a day, got ' || ok || ' recorded and ' || blocked || ' refused';
  -- another assessment and another learner are not affected
  perform public.mastery_record_attempt(b, 'other-assessment', '1.0.0', '{}'::jsonb, '[]'::jsonb, 0.1, 0.7, false, 5);
  perform public.mastery_record_attempt('00000000-0000-0000-0000-0000000005a1', 'limit-assessment', '1.0.0', '{}'::jsonb, '[]'::jsonb, 0.1, 0.7, false, 5);
end $$;

do $$
declare b uuid := '00000000-0000-0000-0000-0000000005b2'; i int; ok int := 0; blocked int := 0; r record;
begin
  for i in 1..15 loop
    begin
      -- a distinct task each time, so the per-task "previous revision still being evaluated" rule does not mask the hourly limit
      perform * from public.mastery_create_submission(b, 'project', 'hourly-task-' || i, '1.0.0', jsonb_build_object('document', 'text ' || i), '{}', null, null, null);
      ok := ok + 1;
    exception when raise_exception then
      assert sqlerrm like 'rate_limited%', 'unexpected error ' || sqlerrm;
      blocked := blocked + 1;
    end;
  end loop;
  assert ok = 12 and blocked = 3, 'twelve submissions an hour, got ' || ok || ' stored and ' || blocked || ' refused';
end $$;

-- ------------------------------------------------------------------------------------------------------------------------------
-- S-03 / S-04: self-declarations and goals through the API roles are bounded and shaped.
-- ------------------------------------------------------------------------------------------------------------------------------
set local role authenticated;
\o /dev/null
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005b2', true);
\o
do $$
declare i int; ok int := 0; id1 uuid; id2 uuid;
begin
  begin perform public.declare_skill('zz.made-up'); assert false, 'an unknown skill area was accepted'; exception when raise_exception then assert sqlerrm like 'unknown skill area%', sqlerrm; end;
  begin perform public.declare_skill(null); assert false, 'null skill accepted'; exception when raise_exception then null; end;
  id1 := public.declare_skill('ai.sec-declared');
  id2 := public.declare_skill('ai.sec-declared');
  assert id1 is not null and id2 is null, 'declaring twice stays idempotent';
  for i in 1..260 loop
    begin perform public.declare_skill('sw.bulk-' || i); ok := ok + 1; exception when raise_exception then assert sqlerrm like 'declaration limit reached%', sqlerrm; end;
  end loop;
  assert ok = 199, 'a learner may hold at most 200 self-declarations, accepted ' || (ok + 1);
  assert public.declare_skill('ai.sec-declared') is null, 'an existing declaration is still idempotent at the cap';
end $$;
do $$
declare i int; ok int := 0;
begin
  for i in 1..70 loop
    begin insert into public.career_goals (user_id, role_id) values ('00000000-0000-0000-0000-0000000005b2', 'bulk-role-' || i); ok := ok + 1; exception when raise_exception then assert sqlerrm like 'career goal limit reached%', sqlerrm; end;
  end loop;
  assert ok = 50, 'a learner may hold at most 50 goals, accepted ' || ok;
end $$;
reset role;

-- ------------------------------------------------------------------------------------------------------------------------------
-- The ledger itself: authority and kind cannot be forged by anyone with a client role, and replays do not double-count.
-- ------------------------------------------------------------------------------------------------------------------------------
do $$
declare a uuid := '00000000-0000-0000-0000-0000000005a1'; first_id uuid; again uuid;
begin
  first_id := public.record_learner_evidence(a, 'ai.sec-b', 'assessment_passed', 'system', 'race:1');
  again := public.record_learner_evidence(a, 'ai.sec-b', 'assessment_passed', 'system', 'race:1');
  assert first_id is not null and again is null, 'a replay of the same evidence writes nothing';
  begin perform public.record_learner_evidence(a, 'ai.sec-b', 'project_accepted', 'learner', 'forge:1'); assert false, 'a learner-authority project acceptance was stored'; exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.sec-b', 'simulation_passed', 'system', 'forge:2'); assert false, 'a system-authority simulation pass was stored'; exception when check_violation then null; end;
  begin perform public.record_learner_evidence(a, 'ai.sec-b', 'external_validated', 'learner', 'forge:3'); assert false, 'learner-validated external evidence was stored'; exception when check_violation then null; end;
end $$;

rollback;
select 'security-evidence: all expectations held' as result;
