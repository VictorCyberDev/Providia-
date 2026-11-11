-- 0138 Ambassador OS: durable notification outbox, application review workflow, versioned commission policy.
--
-- Additive and reversible. Nothing here drops or rewrites existing data.
--
--  1. ambassadors.applicant_name / applicant_email are filled from the profile/auth user when a legacy code path (ambassador_apply, 0077)
--     inserts without them. 0137 made them NOT NULL, which broke that path (tests/sql/partners-ambassadors.sql).
--  2. public.ambassador_notifications: a transactional outbox. A trigger on public.ambassadors writes the notification obligations IN THE SAME
--     TRANSACTION as the application / decision, with stable idempotency keys, so an application can never be saved without its owner email
--     being owed, and a retry or double click can never create a second one. A worker (src/lib/partners/notifications.ts, cron job
--     partners/notifications) claims rows with FOR UPDATE SKIP LOCKED, sends, records the provider message id and schedules retries.
--  3. public.ambassador_info_requests: "request more information" without a new status (the status graph in 0077 is unchanged).
--  4. ambassador_transition is replaced: a transition to the SAME status is refused (no double approval), and a rejection needs a reason.
--  5. ambassador_admin_detail / ambassador_provisioning / ambassador_notification_summary: read models for the admin review page.
--  6. ambassador_commission_policies + commission_ledger.policy_version: versioned, explicitly approved commission policy. No policy is seeded:
--     until the owner approves one, ambassadors earn nothing from this table (same behaviour as before when AMBASSADOR_COMMISSION_BPS was unset).
--
-- Rollback (in this order):
--   select cron.unschedule('partners-notifications');
--   drop trigger if exists ambassador_notify_on_change on public.ambassadors; drop trigger if exists ambassador_fill_identity on public.ambassadors;
--   drop function public.ambassador_notify_on_change(), public.ambassador_fill_identity(), public.ambassador_notification_enqueue(uuid,text,text,text,jsonb,timestamptz),
--     public.ambassador_notification_claim(int), public.ambassador_notification_finish(uuid,boolean,text,text,text,boolean,int),
--     public.ambassador_notification_defer(uuid,int), public.ambassador_notification_delivery_event(text,text,text,timestamptz),
--     public.ambassador_notification_summary(), public.ambassador_notification_resend(uuid,text), public.ambassador_notification_alert(uuid,text), public.ambassador_approval_invite_record(uuid,text,boolean,text), public.ambassador_info_request_create(uuid,text,text),
--     public.ambassador_info_respond(uuid,uuid,text), public.ambassador_admin_detail(uuid), public.ambassador_provisioning(uuid);
--   drop table public.ambassador_info_requests, public.ambassador_notifications, public.ambassador_commission_policies;
--   alter table public.commission_ledger drop column policy_version;
--   (restore ambassador_transition from 0133)

-- ───────────────────────── 1. identity fill for legacy insert paths ─────────────────────────
create or replace function public.ambassador_fill_identity() returns trigger
language plpgsql security definer set search_path = public, auth, pg_temp as $$
begin
  if new.applicant_name is null or btrim(new.applicant_name) = '' then
    select nullif(btrim(p.full_name), '') into new.applicant_name from public.profiles p where p.id = new.user_id;
    new.applicant_name := coalesce(new.applicant_name, 'Providia member');
  end if;
  if new.applicant_email is null or btrim(new.applicant_email) = '' then
    select lower(nullif(btrim(u.email), '')) into new.applicant_email from auth.users u where u.id = new.user_id;
    new.applicant_email := coalesce(new.applicant_email, concat('missing+', new.id::text, '@invalid.providia.local'));
  end if;
  return new;
end $$;
revoke all on function public.ambassador_fill_identity() from public, anon, authenticated;
drop trigger if exists ambassador_fill_identity on public.ambassadors;
create trigger ambassador_fill_identity before insert on public.ambassadors for each row execute function public.ambassador_fill_identity();

-- ───────────────────────── 2. the outbox ─────────────────────────
create table if not exists public.ambassador_notifications (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  ambassador_id uuid not null references public.ambassadors (id) on delete cascade,
  event_type text not null check (event_type in (
    'application_received_owner', 'application_received_applicant', 'application_approved_ambassador', 'application_approved_owner',
    'application_rejected_applicant', 'info_requested_applicant', 'info_response_owner')),
  recipient_kind text not null check (recipient_kind in ('owner', 'applicant')),
  -- The owner address is NOT stored: it is read from OWNER_EMAIL when the mail is sent, so it can be corrected without touching rows.
  recipient_email text check (recipient_email is null or length(recipient_email) between 3 and 320),
  idempotency_key text not null unique check (length(idempotency_key) between 3 and 200),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 8000),
  status text not null default 'pending' check (status in ('pending', 'processing', 'retry_scheduled', 'sent', 'permanently_failed')),
  attempt_count int not null default 0 check (attempt_count >= 0),
  max_attempts int not null default 6 check (max_attempts between 1 and 20),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_attempt_at timestamptz,
  provider text check (provider is null or provider in ('brevo', 'resend')),
  provider_message_id text check (provider_message_id is null or length(provider_message_id) <= 300),
  accepted_at timestamptz,                       -- the provider ACCEPTED the message (not the same as delivered)
  delivery_state text not null default 'unknown' check (delivery_state in ('unknown', 'delayed', 'delivered', 'bounced', 'complained')),
  delivered_at timestamptz,
  bounced_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 300),   -- sanitized: no addresses, no keys, no bodies
  alerted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ambassador_notifications_sent_has_acceptance check (status <> 'sent' or accepted_at is not null)
);
create index if not exists ambassador_notifications_due on public.ambassador_notifications (next_attempt_at) where status in ('pending', 'retry_scheduled');
create index if not exists ambassador_notifications_stale on public.ambassador_notifications (locked_at) where status = 'processing';
create index if not exists ambassador_notifications_ambassador on public.ambassador_notifications (ambassador_id, seq);
create index if not exists ambassador_notifications_provider_msg on public.ambassador_notifications (provider_message_id) where provider_message_id is not null;

alter table public.ambassador_notifications enable row level security;
revoke all on table public.ambassador_notifications from public, anon, authenticated;

-- Idempotent enqueue. Returns the row id (existing or new).
create or replace function public.ambassador_notification_enqueue(p_ambassador uuid, p_event text, p_kind text, p_key text, p_payload jsonb default '{}', p_due timestamptz default now())
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_email text;
begin
  if p_kind = 'applicant' then select applicant_email into v_email from public.ambassadors where id = p_ambassador; end if;
  insert into public.ambassador_notifications (ambassador_id, event_type, recipient_kind, recipient_email, idempotency_key, payload, next_attempt_at)
  values (p_ambassador, p_event, p_kind, v_email, p_key, coalesce(p_payload, '{}'::jsonb), coalesce(p_due, now()))
  on conflict (idempotency_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.ambassador_notifications where idempotency_key = p_key; end if;
  return v_id;
end $$;
revoke all on function public.ambassador_notification_enqueue(uuid, text, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.ambassador_notification_enqueue(uuid, text, text, text, jsonb, timestamptz) to service_role;

-- The obligation is written in the SAME transaction as the application or the decision.
create or replace function public.ambassador_notify_on_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    perform public.ambassador_notification_enqueue(new.id, 'application_received_owner', 'owner', 'app-owner:' || new.id::text);
    perform public.ambassador_notification_enqueue(new.id, 'application_received_applicant', 'applicant', 'app-ack:' || new.id::text);
  elsif new.status is distinct from old.status then
    if new.status = 'approved' then
      perform public.ambassador_notification_enqueue(new.id, 'application_approved_ambassador', 'applicant', 'approved:' || new.id::text, jsonb_build_object('decidedBy', new.decided_by));
      perform public.ambassador_notification_enqueue(new.id, 'application_approved_owner', 'owner', 'approved-owner:' || new.id::text, jsonb_build_object('decidedBy', new.decided_by, 'approvedAt', now()));
    elsif new.status = 'rejected' then
      perform public.ambassador_notification_enqueue(new.id, 'application_rejected_applicant', 'applicant', 'rejected:' || new.id::text, jsonb_build_object('reason', coalesce(new.note, '')));
    end if;
  end if;
  return new;
end $$;
revoke all on function public.ambassador_notify_on_change() from public, anon, authenticated;
drop trigger if exists ambassador_notify_on_change on public.ambassadors;
create trigger ambassador_notify_on_change after insert or update of status on public.ambassadors for each row execute function public.ambassador_notify_on_change();

-- Claim due rows. A row stuck in 'processing' for 10 minutes (a crashed worker) is claimable again. Every claim is an attempt.
create or replace function public.ambassador_notification_claim(p_limit int default 20, p_ambassador uuid default null)
returns setof public.ambassador_notifications language plpgsql security definer set search_path = public, pg_temp as $$
begin
  return query
  with c as (
    select n.id from public.ambassador_notifications n
     where ((n.status in ('pending', 'retry_scheduled') and n.next_attempt_at <= now()) or (n.status = 'processing' and n.locked_at < now() - interval '10 minutes'))
       and (p_ambassador is null or n.ambassador_id = p_ambassador)
     order by n.seq for update skip locked limit greatest(1, least(coalesce(p_limit, 20), 50)))
  update public.ambassador_notifications n
     set status = 'processing', locked_at = now(), attempt_count = n.attempt_count + 1, last_attempt_at = now(), updated_at = now()
    from c where n.id = c.id
  returning n.*;
end $$;
revoke all on function public.ambassador_notification_claim(int, uuid) from public, anon, authenticated;
grant execute on function public.ambassador_notification_claim(int, uuid) to service_role;

-- Record the outcome of ONE attempt. Success = the provider accepted the message (delivery is a separate, later signal).
create or replace function public.ambassador_notification_finish(p_id uuid, p_ok boolean, p_provider text, p_message_id text, p_error text, p_retryable boolean, p_retry_in_seconds int)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare n public.ambassador_notifications%rowtype; v_status text;
begin
  select * into n from public.ambassador_notifications where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if n.status = 'sent' then return jsonb_build_object('status', 'sent', 'attempts', n.attempt_count); end if;
  if p_ok then
    update public.ambassador_notifications set status = 'sent', provider = p_provider, provider_message_id = left(nullif(p_message_id, ''), 300),
      accepted_at = now(), last_error = null, locked_at = null, updated_at = now() where id = p_id;
    return jsonb_build_object('status', 'sent', 'attempts', n.attempt_count);
  end if;
  v_status := case when coalesce(p_retryable, false) and n.attempt_count < n.max_attempts then 'retry_scheduled' else 'permanently_failed' end;
  update public.ambassador_notifications set status = v_status, provider = coalesce(p_provider, provider), last_error = left(coalesce(p_error, 'unknown'), 300), locked_at = null,
    next_attempt_at = case when v_status = 'retry_scheduled' then now() + make_interval(secs => greatest(30, least(coalesce(p_retry_in_seconds, 60), 86400))) else next_attempt_at end,
    updated_at = now() where id = p_id;
  return jsonb_build_object('status', v_status, 'attempts', n.attempt_count, 'maxAttempts', n.max_attempts);
end $$;
revoke all on function public.ambassador_notification_finish(uuid, boolean, text, text, text, boolean, int) from public, anon, authenticated;
grant execute on function public.ambassador_notification_finish(uuid, boolean, text, text, text, boolean, int) to service_role;

-- Put a claimed row back without spending an attempt (used when a dependency, e.g. the approval mail, is not finished yet).
create or replace function public.ambassador_notification_defer(p_id uuid, p_seconds int) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.ambassador_notifications set status = 'retry_scheduled', attempt_count = greatest(0, attempt_count - 1), locked_at = null,
    next_attempt_at = now() + make_interval(secs => greatest(10, least(coalesce(p_seconds, 60), 3600))), updated_at = now()
   where id = p_id and status = 'processing'
$$;
revoke all on function public.ambassador_notification_defer(uuid, int) from public, anon, authenticated;
grant execute on function public.ambassador_notification_defer(uuid, int) to service_role;

-- Provider webhook: delivered / bounced / complained / delayed. A bounce is never overwritten by a later "delivered".
create or replace function public.ambassador_notification_delivery_event(p_provider text, p_message_id text, p_state text, p_at timestamptz default now())
returns boolean language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid; v_cur text;
begin
  if p_state not in ('delayed', 'delivered', 'bounced', 'complained') then raise exception 'partners:bad_decision' using errcode = 'P0001'; end if;
  select id, delivery_state into v_id, v_cur from public.ambassador_notifications
   where provider = p_provider and provider_message_id = left(nullif(btrim(p_message_id), ''), 300) for update;
  if v_id is null then return false; end if;
  if v_cur in ('bounced', 'complained') then return true; end if;
  update public.ambassador_notifications set delivery_state = p_state,
    delivered_at = case when p_state = 'delivered' then coalesce(p_at, now()) else delivered_at end,
    bounced_at = case when p_state in ('bounced', 'complained') then coalesce(p_at, now()) else bounced_at end,
    updated_at = now() where id = v_id;
  return true;
end $$;
revoke all on function public.ambassador_notification_delivery_event(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.ambassador_notification_delivery_event(text, text, text, timestamptz) to service_role;

-- Admin "send again": only a permanently failed (or bounced) row, and the action is audited in the status log.
create or replace function public.ambassador_notification_resend(p_id uuid, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare n public.ambassador_notifications%rowtype;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into n from public.ambassador_notifications where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if not (n.status = 'permanently_failed' or n.delivery_state in ('bounced', 'complained')) then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  update public.ambassador_notifications set status = 'pending', attempt_count = 0, next_attempt_at = now(), last_error = null, alerted_at = null,
    delivery_state = 'unknown', bounced_at = null, delivered_at = null, provider_message_id = null, accepted_at = null, updated_at = now() where id = p_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note)
  select a.id, a.status, a.status, p_actor, left('resend ' || n.event_type, 500) from public.ambassadors a where a.id = n.ambassador_id;
  return jsonb_build_object('id', p_id, 'status', 'pending');
end $$;
revoke all on function public.ambassador_notification_resend(uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_notification_resend(uuid, text) to service_role;

create or replace function public.ambassador_notification_summary() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pending', count(*) filter (where status = 'pending'),
    'processing', count(*) filter (where status = 'processing'),
    'retryScheduled', count(*) filter (where status = 'retry_scheduled'),
    'sent', count(*) filter (where status = 'sent'),
    'permanentlyFailed', count(*) filter (where status = 'permanently_failed'),
    'bounced', count(*) filter (where delivery_state in ('bounced', 'complained')),
    'oldestDueSeconds', coalesce(extract(epoch from now() - min(next_attempt_at) filter (where status in ('pending', 'retry_scheduled')))::int, 0))
  from public.ambassador_notifications
$$;
revoke all on function public.ambassador_notification_summary() from public, anon, authenticated;
grant execute on function public.ambassador_notification_summary() to service_role;

-- A permanently failed mail must never be silent: a durable admin-queue item (deduplicated per notification), marked once on the row.
create or replace function public.ambassador_notification_alert(p_id uuid, p_error text) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n public.ambassador_notifications%rowtype;
begin
  select * into n from public.ambassador_notifications where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if n.alerted_at is not null then return false; end if;
  insert into public.admin_actions (kind, title, why, severity, deep_link, dedupe_key)
  values ('ambassador_email_failed',
          left('Ambassador email could not be sent: ' || replace(n.event_type, '_', ' ') || ' (application ' || upper(substr(replace(n.ambassador_id::text, '-', ''), 1, 8)) || ')', 240),
          left('Gave up after ' || n.attempt_count || ' attempts. Last error: ' || coalesce(nullif(p_error, ''), 'unknown') || '. Open the application and use Resend once the cause is fixed.', 1000),
          'high', '/admin/people/ambassadors/' || n.ambassador_id::text, 'ambassador-email-failed:' || n.id::text)
  on conflict (dedupe_key) do nothing;
  update public.ambassador_notifications set alerted_at = now(), updated_at = now() where id = p_id;
  return true;
end $$;
revoke all on function public.ambassador_notification_alert(uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_notification_alert(uuid, text) to service_role;

-- Keeps the older ambassador_approval_invites table (0133) truthful about the approval mail. Never downgrades an accepted invite.
create or replace function public.ambassador_approval_invite_record(p_ambassador uuid, p_recipient text, p_ok boolean, p_error text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.ambassador_approval_invites (ambassador_id, user_id, recipient, status, idempotency_key, sent_at, last_error, updated_at)
  select a.id, a.user_id, p_recipient, case when p_ok then 'sent' else 'failed' end, 'ambassador-approved:' || a.id::text, case when p_ok then now() end, left(p_error, 300), now()
    from public.ambassadors a where a.id = p_ambassador
  on conflict (ambassador_id) do update set recipient = excluded.recipient, status = excluded.status, sent_at = coalesce(excluded.sent_at, public.ambassador_approval_invites.sent_at),
    last_error = excluded.last_error, updated_at = now()
   where public.ambassador_approval_invites.status in ('pending', 'sent', 'failed')
$$;
revoke all on function public.ambassador_approval_invite_record(uuid, text, boolean, text) from public, anon, authenticated;
grant execute on function public.ambassador_approval_invite_record(uuid, text, boolean, text) to service_role;

-- ───────────────────────── 3. information requests ─────────────────────────
create table if not exists public.ambassador_info_requests (
  id uuid primary key default gen_random_uuid(),
  ambassador_id uuid not null references public.ambassadors (id) on delete cascade,
  message text not null check (length(btrim(message)) between 10 and 1500),
  requested_by text not null check (length(btrim(requested_by)) > 0),
  status text not null default 'open' check (status in ('open', 'answered')),
  response text check (response is null or length(btrim(response)) between 10 and 3000),
  requested_at timestamptz not null default now(),
  answered_at timestamptz,
  constraint ambassador_info_requests_answer check ((status = 'open' and response is null and answered_at is null) or (status = 'answered' and response is not null and answered_at is not null))
);
create unique index if not exists ambassador_info_requests_one_open on public.ambassador_info_requests (ambassador_id) where status = 'open';
alter table public.ambassador_info_requests enable row level security;
revoke all on table public.ambassador_info_requests from public, anon, authenticated;

create or replace function public.ambassador_info_request_create(p_id uuid, p_message text, p_actor text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_req uuid;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.ambassadors where id = p_id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if a.status <> 'applied' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if length(btrim(coalesce(p_message, ''))) not between 10 and 1500 then raise exception 'partners:invalid' using errcode = 'P0001'; end if;
  if exists (select 1 from public.ambassador_info_requests where ambassador_id = p_id and status = 'open') then raise exception 'partners:info_request_open' using errcode = 'P0001'; end if;
  insert into public.ambassador_info_requests (ambassador_id, message, requested_by) values (p_id, btrim(p_message), p_actor) returning id into v_req;
  perform public.ambassador_notification_enqueue(p_id, 'info_requested_applicant', 'applicant', 'info:' || v_req::text, jsonb_build_object('requestId', v_req, 'message', btrim(p_message)));
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (p_id, a.status, a.status, p_actor, 'more information requested');
  return jsonb_build_object('requestId', v_req, 'ambassadorId', p_id);
end $$;
revoke all on function public.ambassador_info_request_create(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_info_request_create(uuid, text, text) to service_role;

create or replace function public.ambassador_info_respond(p_user uuid, p_request uuid, p_response text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; r public.ambassador_info_requests%rowtype;
begin
  select * into a from public.ambassadors where user_id = p_user for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  select * into r from public.ambassador_info_requests where id = p_request and ambassador_id = a.id for update;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  if r.status <> 'open' then raise exception 'partners:bad_transition' using errcode = 'P0001'; end if;
  if length(btrim(coalesce(p_response, ''))) not between 10 and 3000 then raise exception 'partners:invalid' using errcode = 'P0001'; end if;
  update public.ambassador_info_requests set status = 'answered', response = btrim(p_response), answered_at = now() where id = r.id;
  perform public.ambassador_notification_enqueue(a.id, 'info_response_owner', 'owner', 'info-response:' || r.id::text, jsonb_build_object('requestId', r.id));
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (a.id, a.status, a.status, 'applicant', 'information provided');
  return jsonb_build_object('requestId', r.id, 'status', 'answered');
end $$;
revoke all on function public.ambassador_info_respond(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ambassador_info_respond(uuid, uuid, text) to service_role;

-- ───────────────────────── 4. transition: no double approval, rejection needs a reason ─────────────────────────
create or replace function public.ambassador_transition(p_id uuid, p_to text, p_actor text, p_note text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype; v_from text; v_campaign text; v_link jsonb := null;
begin
  if nullif(btrim(p_actor), '') is null then raise exception 'partners:actor_required' using errcode = 'P0001'; end if;
  select * into a from public.ambassadors where id = p_id for update;      -- serialises concurrent clicks
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  v_from := a.status;
  if p_to not in ('applied', 'approved', 'active', 'paused', 'rejected') then raise exception 'partners:invalid_status' using errcode = 'P0001'; end if;
  -- The graph is checked here first (same rules as the ambassador_status_guard trigger) so the caller gets bad_transition, not a side error.
  if not ((v_from = 'applied' and p_to in ('approved', 'rejected')) or (v_from = 'approved' and p_to in ('active', 'paused'))
       or (v_from = 'active' and p_to = 'paused') or (v_from = 'paused' and p_to in ('active', 'rejected'))) then
    raise exception 'partners:bad_transition' using errcode = 'P0001';
  end if;
  if p_to = 'rejected' and nullif(btrim(coalesce(p_note, '')), '') is null then raise exception 'partners:reason_required' using errcode = 'P0001'; end if;
  if p_to = 'active' then
    select slug into v_campaign from public.ambassador_campaigns
     where status = 'live' and (starts_on is null or starts_on <= current_date) and (ends_on is null or ends_on >= current_date)
     order by case when slug = 'ambassador-evergreen' then 0 else 1 end, starts_on desc nulls last, created_at asc limit 1;
    if v_campaign is null then raise exception 'partners:campaign_not_live' using errcode = 'P0001'; end if;
  end if;
  update public.ambassadors set status = p_to,
    decided_by = case when p_to in ('approved', 'rejected') then p_actor else decided_by end,
    decided_at = case when p_to in ('approved', 'rejected') then now() else decided_at end,
    activated_at = case when p_to = 'active' then coalesce(activated_at, now()) else activated_at end,
    paused_at = case when p_to = 'paused' then now() when p_to = 'active' then null else paused_at end,
    note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 500), ''), note), last_program_activity_at = now(), updated_at = now() where id = p_id;
  insert into public.ambassador_status_log (ambassador_id, from_status, to_status, actor, note) values (p_id, v_from, p_to, p_actor, left(p_note, 500));
  if p_to = 'approved' then perform public.ambassador_assign_onboarding(p_id); end if;
  if p_to = 'active' then v_link := public.ambassador_link_create(a.user_id, v_campaign, 'campus'); end if;
  return jsonb_build_object('ambassadorId', p_id, 'userId', a.user_id, 'from', v_from, 'status', p_to, 'campaign', v_campaign, 'referral', v_link,
    'provisioning', public.ambassador_provisioning(p_id));
end $$;
revoke all on function public.ambassador_transition(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.ambassador_transition(uuid, text, text, text) to service_role;

-- ───────────────────────── 5. read models ─────────────────────────
-- "Provisioned" is a fact, not a hope: the ambassador has at least one mission assigned. Links are created at activation (first login).
create or replace function public.ambassador_provisioning(p_id uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'missionsAssigned', (select count(*) from public.ambassador_missions m where m.ambassador_id = p_id),
    'liveCampaigns', (select count(*) from public.ambassador_campaigns where status = 'live'),
    'approvedResources', (select count(distinct resource_id) from public.ambassador_resource_versions where status = 'approved'),
    'links', (select count(*) from public.referral_links l where l.ambassador_id = p_id and l.revoked_at is null),
    'provisioned', exists (select 1 from public.ambassador_missions m where m.ambassador_id = p_id))
$$;
revoke all on function public.ambassador_provisioning(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_provisioning(uuid) to service_role;

create or replace function public.ambassador_admin_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare a public.ambassadors%rowtype;
begin
  select * into a from public.ambassadors where id = p_id;
  if not found then raise exception 'partners:not_found' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'id', a.id, 'userId', a.user_id, 'status', a.status, 'appliedAt', a.applied_at, 'decidedBy', a.decided_by, 'decidedAt', a.decided_at, 'note', a.note,
    'name', a.applicant_name, 'email', a.applicant_email, 'institution', a.institution, 'country', a.country, 'role', a.role, 'program', a.program,
    'profileUrl', a.profile_url, 'primaryChannel', a.primary_channel, 'audienceSize', a.audience_size, 'experience', a.experience,
    'motivation', a.motivation, 'first30Days', a.first_30_days, 'heardAbout', a.heard_about,
    'reference', upper(substr(replace(a.id::text, '-', ''), 1, 8)),
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', l.from_status, 'to', l.to_status, 'actor', l.actor, 'note', l.note, 'at', l.at) order by l.at, l.id) from public.ambassador_status_log l where l.ambassador_id = a.id), '[]'::jsonb),
    'notifications', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'event', n.event_type, 'recipient', n.recipient_kind, 'status', n.status, 'attempts', n.attempt_count,
        'maxAttempts', n.max_attempts, 'provider', n.provider, 'accepted', n.accepted_at is not null, 'deliveryState', n.delivery_state, 'lastError', n.last_error,
        'nextAttemptAt', n.next_attempt_at, 'createdAt', n.created_at, 'sentAt', n.accepted_at) order by n.seq) from public.ambassador_notifications n where n.ambassador_id = a.id), '[]'::jsonb),
    'infoRequests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'message', r.message, 'status', r.status, 'response', r.response, 'requestedBy', r.requested_by, 'requestedAt', r.requested_at, 'answeredAt', r.answered_at) order by r.requested_at) from public.ambassador_info_requests r where r.ambassador_id = a.id), '[]'::jsonb),
    'possibleDuplicates', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'status', d.status, 'institution', d.institution, 'sameEmail', lower(d.applicant_email) = lower(a.applicant_email), 'sameProfile', d.profile_url <> '' and lower(d.profile_url) = lower(a.profile_url)))
        from public.ambassadors d where d.id <> a.id and (lower(d.applicant_email) = lower(a.applicant_email) or (d.profile_url <> '' and lower(d.profile_url) = lower(a.profile_url)))), '[]'::jsonb),
    'provisioning', public.ambassador_provisioning(a.id));
end $$;
revoke all on function public.ambassador_admin_detail(uuid) from public, anon, authenticated;
grant execute on function public.ambassador_admin_detail(uuid) to service_role;

-- ───────────────────────── 6. versioned, explicitly approved commission policy ─────────────────────────
create table if not exists public.ambassador_commission_policies (
  version text primary key check (version ~ '^[a-z0-9][a-z0-9._-]{0,39}$'),
  status text not null default 'draft' check (status in ('draft', 'approved', 'retired')),
  direct_rate_bps int not null check (direct_rate_bps between 0 and 3000),
  first_payment_only boolean not null default true,
  min_level_key text not null default 'operator' references public.ambassador_levels (level_key),
  effective_from timestamptz not null default now(),
  approved_by text,
  approved_at timestamptz,
  approval_reference text check (approval_reference is null or length(btrim(approval_reference)) between 6 and 300),   -- who signed off commercially / legally
  created_at timestamptz not null default now(),
  constraint ambassador_commission_policy_approved check (status = 'draft' or (nullif(btrim(approved_by), '') is not null and approved_at is not null and approval_reference is not null))
);
alter table public.ambassador_commission_policies enable row level security;
revoke all on table public.ambassador_commission_policies from public, anon, authenticated;
-- An approved policy never changes its numbers; a new rate is a new version.
create or replace function public.ambassador_commission_policy_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if old.status in ('approved', 'retired') and (new.direct_rate_bps <> old.direct_rate_bps or new.first_payment_only <> old.first_payment_only
     or new.min_level_key <> old.min_level_key or new.effective_from <> old.effective_from or new.version <> old.version) then
    raise exception 'partners:approved_version_immutable' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.ambassador_commission_policy_guard() from public, anon, authenticated;
drop trigger if exists ambassador_commission_policy_guard on public.ambassador_commission_policies;
create trigger ambassador_commission_policy_guard before update on public.ambassador_commission_policies for each row execute function public.ambassador_commission_policy_guard();

alter table public.commission_ledger add column if not exists policy_version text;

-- ───────────────────────── scheduler ─────────────────────────
-- Recovery worker: every 5 minutes. Idempotent; the same claim function is used by the request-time fast path.
do $$ begin
  if exists (select 1 from cron.job where jobname = 'partners-notifications') then perform cron.unschedule('partners-notifications'); end if;
end $$;
select cron.schedule('partners-notifications', '*/5 * * * *', $$select private.call_collector('partners/notifications')$$);
