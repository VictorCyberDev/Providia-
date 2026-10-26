-- 0090_cron_growth_and_indexnow: schedules for jobs added by the growth and discovery workstreams. Additive.
-- All run from the database (pg_cron + private.call_collector); none depends on GitHub Actions.
-- Rollback: select cron.unschedule('growth-sense'); select cron.unschedule('growth-score'); select cron.unschedule('growth-purge'); select cron.unschedule('indexnow-submit');
select cron.schedule('growth-sense', '40 3 * * *', $$select private.call_collector('growth/sense')$$);
select cron.schedule('growth-score', '55 3 * * *', $$select private.call_collector('growth/score')$$);
select cron.schedule('growth-purge', '15 5 * * *', $$select private.call_collector('growth/purge')$$);
select cron.schedule('indexnow-submit', '20 */6 * * *', $$select private.call_collector('indexnow')$$);
