-- Down alerts go through Brevo when the vault has 'brevo_api_key', otherwise Resend ('resend_alerts_key').
create or replace function private.alert_owner(p_subject text, p_html text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_brevo text := (select decrypted_secret from vault.decrypted_secrets where name = 'brevo_api_key');
  v_to text := (select decrypted_secret from vault.decrypted_secrets where name = 'owner_email');
begin
  if v_brevo is not null then
    perform net.http_post(
      url := 'https://api.brevo.com/v3/smtp/email',
      headers := jsonb_build_object('api-key', v_brevo, 'Content-Type', 'application/json', 'Accept', 'application/json'),
      body := jsonb_build_object('sender', jsonb_build_object('name', 'Providia alerts', 'email', 'alerts@providia.app'), 'to', jsonb_build_array(jsonb_build_object('email', v_to)), 'subject', p_subject, 'htmlContent', p_html)
    );
  else
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'resend_alerts_key'), 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'Providia alerts <alerts@providia.app>', 'to', jsonb_build_array(v_to), 'subject', p_subject, 'html', p_html)
    );
  end if;
end $$;
revoke all on function private.alert_owner(text, text) from public, anon, authenticated;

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
          perform private.alert_owner('providia.app looks DOWN', format('<p>The health check at https://providia.app/api/health failed (status %s%s). Check Vercel: https://vercel.com/start-up16/providia</p>', coalesce(r.status_code::text, 'none'), case when r.timed_out then ', timed out' else '' end));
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
