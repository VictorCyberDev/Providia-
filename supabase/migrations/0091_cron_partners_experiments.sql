-- 0091_cron_partners_experiments: schedules for partner evaluation and experiment guardrails. Additive; database-scheduled (no GitHub Actions).
-- Rollback: select cron.unschedule('partners-evaluate'); select cron.unschedule('experiments-sweep'); select cron.unschedule('experiments-purge');
select cron.schedule('partners-evaluate', '25 * * * *', $$select private.call_collector('partners/evaluate')$$);
select cron.schedule('experiments-sweep', '10 * * * *', $$select private.call_collector('experiments/sweep')$$);
select cron.schedule('experiments-purge', '25 5 * * *', $$select private.call_collector('experiments/purge')$$);

-- Career-linked opportunity ingestion (no-op until a verified career source is configured; see docs/LAUNCH.md).
-- Rollback: select cron.unschedule('career-ingest');
select cron.schedule('career-ingest', '50 4 * * *', $$select private.call_collector('career-ingest')$$);
