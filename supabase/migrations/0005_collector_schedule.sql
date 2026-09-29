-- Schedules the opportunity collector from the database (pg_cron + pg_net).
-- The CRON_SECRET (same value as the Vercel env var) is stored in Vault; replace the placeholder when applying.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret('<CRON_SECRET>', 'collector_cron_secret', 'Bearer token for https://providia.app/api/cron/*')
where not exists (select 1 from vault.secrets where name = 'collector_cron_secret');

create or replace function private.call_collector(p_job text) returns bigint
language sql security definer set search_path = public as $$
  select net.http_post(
    url := 'https://providia.app/api/cron/' || p_job,
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'collector_cron_secret'), 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 295000
  );
$$;
revoke all on function private.call_collector(text) from public, anon, authenticated;

select cron.schedule('collector-discover', '7 */6 * * *', $$select private.call_collector('discover')$$);
select cron.schedule('collector-process', '*/20 * * * *', $$select private.call_collector('process')$$);
select cron.schedule('collector-daily', '30 4 * * *', $$select private.call_collector('daily')$$);
