-- 0074_cron_authority: schedules for the authority / today / distribution jobs. Additive. Runs from the database (pg_cron +
-- private.call_collector, which posts to /api/cron/<job> with the vault CRON_SECRET); nothing depends on GitHub Actions.
--   authority-compile:    compile and publish the day's Providia Today edition and newsroom items (idempotent)
--   authority-distribute: claim due distribution jobs and deliver them (idempotent; claim uses SKIP LOCKED)
--   authority-freshness:  report assets whose underlying facts changed (stale / needs update)
-- Rollback: select cron.unschedule('authority-compile'); select cron.unschedule('authority-distribute'); select cron.unschedule('authority-freshness');
select cron.schedule('authority-compile', '25 5 * * *', $$select private.call_collector('authority/compile')$$);
select cron.schedule('authority-distribute', '*/15 * * * *', $$select private.call_collector('authority/distribute')$$);
select cron.schedule('authority-freshness', '45 5 * * *', $$select private.call_collector('authority/freshness')$$);
