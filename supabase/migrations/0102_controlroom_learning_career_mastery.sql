-- Control Room expansion: LEARNING, CAREER and MASTERY read models (user-derived => k-anonymity floor 5 on every breakdown
-- and on small scalar counts). No user id, name, answer, submission content or certificate holder is ever read into the output.
-- Course quality-gate status and stale-review detection come from the authored content in the app layer (auditCourses), not SQL.
-- Rollback: drop function if exists public.control_room_learning(timestamptz), public.control_room_career(timestamptz), public.control_room_mastery(timestamptz);

create or replace function public.control_room_learning(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'registered_versions', public.control_room_probe($q$
      select jsonb_build_object('course_versions', count(*), 'courses', count(distinct slug), 'latest_registered_at', max(registered_at)) from public.learn_course_versions
    $q$, array['public.learn_course_versions'], p_now),

    -- Enrolments per course (distinct learners). Courses with fewer than k learners are hidden, not merged.
    'enrollments_by_course', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', slug, 'n', n)), '[]'::jsonb))
      from (select slug, count(distinct user_id) as n from public.learn_enrollments group by 1) t
    $q$, array['public.learn_enrollments'], p_now),

    'enrollment_totals', public.control_room_probe($q$
      select jsonb_build_object(
        'learners', public.control_room_floor_n(count(distinct user_id)),
        'enrollments_total', public.control_room_floor_n(count(*)),
        'enrollments_30d', public.control_room_floor_n(count(*) filter (where enrolled_at >= $1 - interval '30 days')))
      from public.learn_enrollments
    $q$, array['public.learn_enrollments'], p_now),

    'lesson_completions', public.control_room_probe($q$
      select jsonb_build_object(
        'passed_total', public.control_room_floor_n(count(*) filter (where passed)),
        'passed_30d', public.control_room_floor_n(count(*) filter (where passed and first_passed_at >= $1 - interval '30 days')))
      from public.learn_lesson_progress
    $q$, array['public.learn_lesson_progress'], p_now),

    -- Pass rate is published only when at least k submitted attempts exist in the window.
    'assessments', public.control_room_probe($q$
      select jsonb_build_object(
        'windows', coalesce(jsonb_agg(jsonb_build_object('days', w.d, 'submitted', public.control_room_floor_n(x.submitted),
           'passed', public.control_room_floor_n(x.passed),
           'pass_rate_pct', case when x.submitted >= public.control_room_k_floor() then round(100.0 * x.passed / x.submitted, 1) end) order by w.d), '[]'::jsonb),
        'in_progress', (select public.control_room_floor_n(count(*)) from public.learn_assessment_attempts where status = 'open'))
      from (values (30), (90)) w(d)
      cross join lateral (
        select count(*) filter (where status = 'graded') as submitted, count(*) filter (where status = 'graded' and passed) as passed
        from public.learn_assessment_attempts where submitted_at >= $1 - make_interval(days => w.d)) x
    $q$, array['public.learn_assessment_attempts'], p_now),

    'completions_certificates', public.control_room_probe($q$
      select jsonb_build_object(
        'completions_total', public.control_room_floor_n((select count(*) from public.learn_course_completions)),
        'completions_30d', public.control_room_floor_n((select count(*) from public.learn_course_completions where completed_at >= $1 - interval '30 days')),
        'certificates_valid', public.control_room_floor_n((select count(*) from public.learn_course_certificates where status = 'valid')),
        'certificates_issued_30d', public.control_room_floor_n((select count(*) from public.learn_course_certificates where issued_at >= $1 - interval '30 days')),
        'certificates_revoked', public.control_room_floor_n((select count(*) from public.learn_course_certificates where status = 'revoked')))
    $q$, array['public.learn_course_completions', 'public.learn_course_certificates'], p_now),

    -- Abandonment: an enrolment with no completion for that course whose last activity (last_seen_at, else enrolment, else a learning session) is older than 14 days.
    'abandonment', public.control_room_probe($q$
      with e as (
        select en.user_id, en.slug,
               greatest(en.enrolled_at, coalesce(en.last_seen_at, en.enrolled_at),
                        coalesce((select max(s.last_active_at) from public.learn_learning_sessions s where s.user_id = en.user_id and s.slug = en.slug), en.enrolled_at)) as last_active
        from public.learn_enrollments en
        where not exists (select 1 from public.learn_course_completions c where c.user_id = en.user_id and c.slug = en.slug))
      select jsonb_build_object(
        'open_enrollments', public.control_room_floor_n(count(*)),
        'inactive_14d', public.control_room_floor_n(count(*) filter (where last_active < $1 - interval '14 days')))
      from e
    $q$, array['public.learn_enrollments', 'public.learn_course_completions', 'public.learn_learning_sessions'], p_now)
  ));
$$;

create or replace function public.control_room_career(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    'goals_by_role', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', role_id, 'n', n)), '[]'::jsonb))
      from (select role_id, count(*) as n from public.career_goals where archived_at is null group by 1) t
    $q$, array['public.career_goals'], p_now),

    'snapshots', public.control_room_probe($q$
      select jsonb_build_object(
        'snapshots_total', public.control_room_floor_n(count(*)),
        'snapshots_30d', public.control_room_floor_n(count(*) filter (where computed_at >= $1 - interval '30 days')),
        'latest_computed_at', max(computed_at))
      from public.career_snapshots
    $q$, array['public.career_snapshots'], p_now),

    -- Readiness label of each goal's most recent snapshot.
    'readiness_labels', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select label, count(*) as n from (
              select distinct on (goal_id) goal_id, label from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            group by 1) t
    $q$, array['public.career_snapshots'], p_now),

    -- Most common gaps = the next-best-action skill of each goal's latest snapshot when the action is about closing a gap.
    'common_gaps', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', nba_skill, 'n', n)), '[]'::jsonb))
      from (select nba_skill, count(*) as n from (
              select distinct on (goal_id) goal_id, nba_kind, nba_skill from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            where nba_skill is not null and nba_kind in ('learn', 'continue', 'assess', 'build_proof', 'verify_claim', 'no_course')
            group by 1 order by n desc limit 25) t
    $q$, array['public.career_snapshots'], p_now),

    -- "no_course": the engine wanted to recommend a course for a gap and none exists. A real content-gap signal.
    'no_course', public.control_room_probe($q$
      select jsonb_build_object(
        'goals', public.control_room_floor_n(coalesce(sum(n), 0)::bigint),
        'by_skill', public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', nba_skill, 'n', n)) filter (where nba_skill is not null), '[]'::jsonb)))
      from (select nba_skill, count(*) as n from (
              select distinct on (goal_id) goal_id, nba_kind, nba_skill from public.career_snapshots order by goal_id, computed_at desc, id desc) l
            where nba_kind = 'no_course' group by 1) t
    $q$, array['public.career_snapshots'], p_now),

    'interview_practice', public.control_room_probe($q$
      select jsonb_build_object(
        'sessions_30d', public.control_room_floor_n(count(*) filter (where created_at >= $1 - interval '30 days')),
        'sessions_total', public.control_room_floor_n(count(*)),
        'by_kind_30d', public.control_room_floor_rows(coalesce((select jsonb_agg(jsonb_build_object('label', kind, 'n', n)) from (
            select kind, count(*) as n from public.launch_interview_sessions where created_at >= $1 - interval '30 days' group by 1) k), '[]'::jsonb)),
        'completed_30d', public.control_room_floor_n(count(*) filter (where status = 'completed' and created_at >= $1 - interval '30 days')))
      from public.launch_interview_sessions
    $q$, array['public.launch_interview_sessions'], p_now)
  ));
$$;

create or replace function public.control_room_mastery(p_now timestamptz default now()) returns jsonb
language sql stable security invoker set search_path = pg_catalog, public as $$
select jsonb_build_object(
  'as_of', p_now,
  'metrics', jsonb_build_object(

    -- Status of a submission = outcome of its latest decision; a submission without a decision row is "no decision yet".
    'submissions_by_status', public.control_room_probe($q$
      select public.control_room_floor_rows(coalesce(jsonb_agg(jsonb_build_object('label', label, 'n', n)), '[]'::jsonb))
      from (select coalesce(d.outcome, 'no_decision_yet') as label, count(*) as n
            from public.mastery_submissions s left join public.mastery_latest_decision d on d.submission_id = s.id
            group by 1) t
    $q$, array['public.mastery_submissions', 'public.mastery_latest_decision'], p_now),

    'review_queue', public.control_room_probe($q$
      select jsonb_build_object(
        'depth', public.control_room_floor_n(count(*)),
        'oldest_age_hours', case when count(*) >= public.control_room_k_floor() then round((extract(epoch from ($1 - min(queued_at))) / 3600.0)::numeric, 1) end,
        'older_than_2d', public.control_room_floor_n(count(*) filter (where queued_at < $1 - interval '2 days')),
        'older_than_7d', public.control_room_floor_n(count(*) filter (where queued_at < $1 - interval '7 days')))
      from public.mastery_review_queue
    $q$, array['public.mastery_review_queue'], p_now),

    -- Acceptance rate among decided submissions, by who decided (rubric or reviewer). Rate hidden below k decided.
    'acceptance_by_authority', public.control_room_probe($q$
      select coalesce(jsonb_agg(jsonb_build_object('label', authority, 'decided', n, 'accepted', accepted,
               'acceptance_rate_pct', round(100.0 * accepted / n, 1)) order by authority), '[]'::jsonb)
      from (select authority, count(*) as n, count(*) filter (where outcome = 'accepted') as accepted
            from public.mastery_latest_decision where outcome in ('accepted', 'needs_revision', 'rejected')
            group by 1 having count(*) >= public.control_room_k_floor()) t
    $q$, array['public.mastery_latest_decision'], p_now),

    'acceptance_hidden', public.control_room_probe($q$
      select jsonb_build_object('authorities_below_floor', count(*)) from (
        select authority from public.mastery_latest_decision where outcome in ('accepted', 'needs_revision', 'rejected')
        group by 1 having count(*) < public.control_room_k_floor()) t
    $q$, array['public.mastery_latest_decision'], p_now),

    'simulation_runs', public.control_room_probe($q$
      select jsonb_build_object(
        'started_total', public.control_room_floor_n(count(*)),
        'submitted_total', public.control_room_floor_n(count(*) filter (where submitted_at is not null)),
        'started_30d', public.control_room_floor_n(count(*) filter (where started_at >= $1 - interval '30 days')))
      from public.mastery_simulation_runs
    $q$, array['public.mastery_simulation_runs'], p_now),

    'assessment_attempts', public.control_room_probe($q$
      select jsonb_build_object(
        'attempts_30d', public.control_room_floor_n(count(*) filter (where created_at >= $1 - interval '30 days')),
        'pass_rate_30d_pct', case when count(*) filter (where created_at >= $1 - interval '30 days') >= public.control_room_k_floor()
           then round(100.0 * count(*) filter (where passed and created_at >= $1 - interval '30 days') / count(*) filter (where created_at >= $1 - interval '30 days'), 1) end)
      from public.mastery_assessment_attempts
    $q$, array['public.mastery_assessment_attempts'], p_now)
  ));
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'control\_room\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;
