-- Owner alerts: error log, inbox → email, uptime check. Secrets live in Vault:
--   collector_cron_secret (= CRON_SECRET), resend_alerts_key (send-only Resend key), owner_email.
create table if not exists public.error_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  hash text not null,
  source text not null,
  message text not null,
  stack text, path text, digest text, ua text
);
create index if not exists error_events_hash_at on public.error_events (hash, at desc);
alter table public.error_events enable row level security;

-- Every new support message / report is posted to the site, which emails the owner.
create or replace function private.notify_inbox() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform net.http_post(
    url := 'https://providia.app/api/internal/inbox',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'collector_cron_secret'), 'Content-Type', 'application/json'),
    body := jsonb_build_object('id', new.id, 'kind', new.kind, 'body', new.body, 'reference', new.reference, 'email', new.email, 'created_at', new.created_at),
    timeout_milliseconds := 20000
  );
  return new;
end $$;
revoke all on function private.notify_inbox() from public, anon, authenticated;
create trigger inbox_notify after insert on public.inbox for each row execute function private.notify_inbox();

-- Uptime: ping /api/health every 10 minutes; if the previous ping failed, email the owner straight from the
-- database through Resend (works even when the site is down). At most one alert per hour.
create table if not exists private.uptime (id int primary key default 1 check (id = 1), last_request bigint, last_alert timestamptz, down_since timestamptz);
insert into private.uptime (id) values (1) on conflict do nothing;

create or replace function private.uptime_check() returns void
language plpgsql security definer set search_path = public as $$
declare
  st private.uptime;
  r record;
  failed boolean;
begin
  select * into st from private.uptime where id = 1;
  if st.last_request is not null then
    select status_code, timed_out, error_msg into r from net._http_response where id = st.last_request;
    if found then
      failed := coalesce(r.timed_out, false) or r.status_code is distinct from 200;
      if failed then
        update private.uptime set down_since = coalesce(down_since, now()) where id = 1;
        if st.last_alert is null or st.last_alert < now() - interval '1 hour' then
          perform net.http_post(
            url := 'https://api.resend.com/emails',
            headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'resend_alerts_key'), 'Content-Type', 'application/json'),
            body := jsonb_build_object(
              'from', 'Providia alerts <alerts@providia.app>',
              'to', jsonb_build_array((select decrypted_secret from vault.decrypted_secrets where name = 'owner_email')),
              'subject', 'providia.app looks DOWN',
              'html', format('<p>The health check at https://providia.app/api/health failed (status %s%s). Check Vercel: https://vercel.com/start-up16/providia</p>', coalesce(r.status_code::text, 'none'), case when r.timed_out then ', timed out' else '' end)
            )
          );
          update private.uptime set last_alert = now() where id = 1;
        end if;
      else
        update private.uptime set down_since = null where id = 1;
      end if;
    end if;
  end if;
  update private.uptime set last_request = net.http_get(url := 'https://providia.app/api/health', timeout_milliseconds := 20000) where id = 1;
end $$;
revoke all on function private.uptime_check() from public, anon, authenticated;
select cron.schedule('uptime-check', '*/10 * * * *', $$select private.uptime_check()$$);
