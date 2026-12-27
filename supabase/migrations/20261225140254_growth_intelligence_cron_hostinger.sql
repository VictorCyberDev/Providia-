-- Schedule daily growth intelligence through Supabase pg_cron after the production host moved to Hostinger.
-- Reuses private.call_collector so the vaulted collector_cron_secret is sent to https://providia.app/api/cron/intelligence.
-- Schedule: 05:30 UTC (06:30 Africa/Lagos), matching the former Vercel Cron cadence.
-- Rollback: select cron.unschedule('growth-intelligence');

do $migration$
declare
  v_existing_job_id bigint;
begin
  select jobid into v_existing_job_id
  from cron.job
  where jobname = 'growth-intelligence';

  if v_existing_job_id is not null then
    perform cron.unschedule(v_existing_job_id);
  end if;

  perform cron.schedule(
    'growth-intelligence',
    '30 5 * * *',
    'select private.call_collector(''intelligence'')'
  );
end;
$migration$;
