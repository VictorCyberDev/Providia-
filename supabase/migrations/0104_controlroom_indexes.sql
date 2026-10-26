-- Control Room expansion: indexes for the windowed / latest-row queries in 0100-0103 so none is an unbounded scan.
-- Each index is created only when its table exists (some workstream tables may be unapplied on a given database).
-- Rollback: drop index if exists public.cr_collected_posts_first_seen, public.cr_collected_posts_processed, public.cr_snapshots_fetched,
--   public.cr_error_events_at, public.cr_change_events_detected, public.cr_career_snapshots_goal_latest, public.cr_learn_sessions_user_slug,
--   public.cr_learn_attempts_submitted, public.cr_payments_created, public.cr_growth_runs_started, public.cr_growth_decisions_decided,
--   public.cr_growth_signals_created, public.cr_distribution_status, public.cr_mastery_eval_decision, public.cr_experiment_analyses_latest;
do $$
declare
  spec text[];
  specs text[][] := array[
    ['public.collected_posts',               'cr_collected_posts_first_seen',       '(first_seen desc)'],
    ['public.collected_posts',               'cr_collected_posts_processed',        '(processed_at desc) where processed_at is not null'],
    ['public.opportunity_source_snapshots',  'cr_snapshots_fetched',                '(fetched_at desc)'],
    ['public.error_events',                  'cr_error_events_at',                  '(at desc)'],
    ['public.opportunity_change_events',     'cr_change_events_detected',           '(detected_at desc, materiality)'],
    ['public.career_snapshots',              'cr_career_snapshots_goal_latest',     '(goal_id, computed_at desc, id desc)'],
    ['public.learn_learning_sessions',       'cr_learn_sessions_user_slug',         '(user_id, slug, last_active_at desc)'],
    ['public.learn_assessment_attempts',     'cr_learn_attempts_submitted',         '(submitted_at desc) where submitted_at is not null'],
    ['public.payments',                      'cr_payments_created',                 '(created_at desc)'],
    ['public.growth_runs',                   'cr_growth_runs_started',              '(started_at desc)'],
    ['public.growth_decisions',              'cr_growth_decisions_decided',         '(decided_at desc)'],
    ['public.growth_signals',                'cr_growth_signals_created',           '(created_at desc)'],
    ['public.growth_distribution_jobs',      'cr_distribution_status',              '(status, created_at)'],
    ['public.mastery_evaluations',           'cr_mastery_eval_decision',            '(submission_id, created_at desc, id desc) where evaluator_type = ''decision'''],
    ['public.experiment_analyses',           'cr_experiment_analyses_latest',       '(experiment_id, taken_at desc, id desc)']
  ];
  i int;
begin
  for i in 1 .. array_length(specs, 1) loop
    if to_regclass(specs[i][1]) is not null then
      execute format('create index if not exists %I on %s %s', specs[i][2], specs[i][1], specs[i][3]);
    end if;
  end loop;
end $$;
