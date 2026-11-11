-- 0138 ambassador notification outbox, information requests, transition hardening, commission policy guard.
-- Run by scripts/rehearse-migrations.sh. Stops at the first violated expectation. Rolls back everything.
\set ON_ERROR_STOP on
begin;

create function pg_temp.mkuser(p_email text, p_meta jsonb default '{}') returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values (v, p_email, p_meta, now()); return v; end $$;
create function pg_temp.fails(p_sql text, p_pattern text) returns boolean language plpgsql as $$
begin execute p_sql; return false;
exception when others then return sqlerrm like p_pattern or sqlstate = p_pattern;
end $$;

do $$
declare
  u uuid := pg_temp.mkuser('notify-amb@example.test'); u2 uuid := pg_temp.mkuser('notify-other@example.test');
  a uuid; a2 uuid; r jsonb; n public.ambassador_notifications%rowtype; claimed int; req uuid; v_before int;
begin
  -- ── an application writes BOTH obligations in the same transaction, once ──
  a := (public.ambassador_apply(u, 'University of Lagos', 'NG', 'I run the careers club.')->>'ambassadorId')::uuid;
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a) = 2, 'application creates exactly two notifications';
  assert exists (select 1 from public.ambassador_notifications where idempotency_key = 'app-owner:' || a and recipient_kind = 'owner' and recipient_email is null and event_type = 'application_received_owner' and status = 'pending'), 'owner notification owed; address resolved at send time';
  assert exists (select 1 from public.ambassador_notifications where idempotency_key = 'app-ack:' || a and recipient_kind = 'applicant' and recipient_email = 'notify-amb@example.test'), 'applicant acknowledgement owed to the applicant address';
  perform public.ambassador_apply(u, 'University of Lagos', 'NG', 'again');
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a) = 2, 'a repeated application creates no new notifications';
  assert (select applicant_email from public.ambassadors where id = a) = 'notify-amb@example.test', 'legacy apply path fills the identity (0137 NOT NULL regression)';
  assert public.ambassador_notification_enqueue(a, 'application_received_owner', 'owner', 'app-owner:' || a) = (select id from public.ambassador_notifications where idempotency_key = 'app-owner:' || a), 'enqueue is idempotent and returns the existing row';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a) = 2, 'still two';

  -- ── claim / finish / retry / permanent failure ──
  select count(*) into claimed from public.ambassador_notification_claim(10, a);
  assert claimed = 2, 'both rows claimed';
  assert (select count(*) from public.ambassador_notification_claim(10, a)) = 0, 'a claimed row is not claimed twice';
  select * into n from public.ambassador_notifications where idempotency_key = 'app-owner:' || a;
  assert n.status = 'processing' and n.attempt_count = 1 and n.locked_at is not null, 'claimed row is processing with one attempt';
  r := public.ambassador_notification_finish(n.id, false, 'resend', null, 'http_503', true, 120);
  assert r->>'status' = 'retry_scheduled', 'retryable failure schedules a retry';
  select * into n from public.ambassador_notifications where id = n.id;
  assert n.next_attempt_at > now() + interval '60 seconds' and n.last_error = 'http_503' and n.locked_at is null, 'backoff recorded';
  assert (select count(*) from public.ambassador_notification_claim(10, a)) = 0, 'not due yet';
  update public.ambassador_notifications set next_attempt_at = now() - interval '1 second' where id = n.id;
  assert (select count(*) from public.ambassador_notification_claim(10, a)) = 1, 'claimable again once due';
  r := public.ambassador_notification_finish(n.id, true, 'resend', 'msg_123', null, null, null);
  assert r->>'status' = 'sent', 'success recorded';
  select * into n from public.ambassador_notifications where id = n.id;
  assert n.status = 'sent' and n.provider = 'resend' and n.provider_message_id = 'msg_123' and n.accepted_at is not null and n.delivery_state = 'unknown' and n.attempt_count = 2, 'accepted by provider, delivery still unknown, two attempts';
  r := public.ambassador_notification_finish(n.id, false, 'resend', null, 'late', true, 60);
  assert r->>'status' = 'sent', 'a sent row never goes back';
  assert pg_temp.fails($q$update public.ambassador_notifications set status = 'sent', accepted_at = null where id = '$q$ || n.id || $q$'$q$, '23514'), 'sent requires provider acceptance';

  -- permanent failure after max attempts, and on a non-retryable error
  select * into n from public.ambassador_notifications where idempotency_key = 'app-ack:' || a;
  update public.ambassador_notifications set attempt_count = max_attempts, status = 'processing' where id = n.id;
  r := public.ambassador_notification_finish(n.id, false, 'brevo', null, 'http_503', true, 60);
  assert r->>'status' = 'permanently_failed', 'attempts exhausted -> permanently failed';
  assert public.ambassador_notification_alert(n.id, 'http_503'), 'first alert is raised';
  assert not public.ambassador_notification_alert(n.id, 'http_503'), 'and only once';
  assert exists (select 1 from public.admin_actions where dedupe_key = 'ambassador-email-failed:' || n.id and severity = 'high' and deep_link = '/admin/people/ambassadors/' || a), 'durable admin-queue item';
  perform public.ambassador_approval_invite_record(a, 'notify-amb@example.test', false, 'http_503');
  assert (select status from public.ambassador_approval_invites where ambassador_id = a) = 'failed', 'invite mirror records the failure';
  perform public.ambassador_approval_invite_record(a, 'notify-amb@example.test', true, null);
  assert (select status from public.ambassador_approval_invites where ambassador_id = a) = 'sent', 'and the later success';
  update public.ambassador_approval_invites set status = 'accepted' where ambassador_id = a;
  perform public.ambassador_approval_invite_record(a, 'notify-amb@example.test', false, 'late');
  assert (select status from public.ambassador_approval_invites where ambassador_id = a) = 'accepted', 'an accepted invite is never downgraded';
  r := public.ambassador_notification_resend(n.id, 'owner@example.test');
  assert r->>'status' = 'pending' and (select attempt_count from public.ambassador_notifications where id = n.id) = 0, 'admin resend resets the row';
  assert pg_temp.fails($q$select public.ambassador_notification_resend('$q$ || n.id || $q$', 'owner@example.test')$q$, '%bad_transition%'), 'only failed rows can be resent';
  assert pg_temp.fails($q$select public.ambassador_notification_resend('$q$ || n.id || $q$', '')$q$, '%actor_required%'), 'resend needs an actor';
  -- a crashed worker: processing for more than 10 minutes is claimable again
  update public.ambassador_notifications set status = 'processing', locked_at = now() - interval '11 minutes', attempt_count = 1 where id = n.id;
  assert (select count(*) from public.ambassador_notification_claim(10, a)) = 1, 'stale lock recovered';
  perform public.ambassador_notification_defer(n.id, 60);
  assert (select status = 'retry_scheduled' and attempt_count = 1 from public.ambassador_notifications where id = n.id), 'defer gives the attempt back';

  -- ── delivery events: delivered, then a bounce is final ──
  select * into n from public.ambassador_notifications where idempotency_key = 'app-owner:' || a;
  assert public.ambassador_notification_delivery_event('resend', 'msg_123', 'delivered', now()), 'event matched';
  assert (select delivery_state from public.ambassador_notifications where id = n.id) = 'delivered', 'delivered recorded';
  assert not public.ambassador_notification_delivery_event('resend', 'unknown-id', 'delivered', now()), 'unknown message id is ignored';
  assert not public.ambassador_notification_delivery_event('brevo', 'msg_123', 'delivered', now()), 'provider must match';
  perform public.ambassador_notification_delivery_event('resend', 'msg_123', 'bounced', now());
  perform public.ambassador_notification_delivery_event('resend', 'msg_123', 'delivered', now());
  assert (select delivery_state from public.ambassador_notifications where id = n.id) = 'bounced', 'a bounce is not overwritten by a later delivered';
  assert pg_temp.fails($q$select public.ambassador_notification_delivery_event('resend', 'msg_123', 'opened', now())$q$, '%bad_decision%'), 'unknown state refused';

  -- ── information request: only for an applicant under review, one open at a time ──
  r := public.ambassador_info_request_create(a, 'Please share a link to your campus group or club page.', 'owner@example.test');
  req := (r->>'requestId')::uuid;
  assert exists (select 1 from public.ambassador_notifications where idempotency_key = 'info:' || req and event_type = 'info_requested_applicant' and recipient_email = 'notify-amb@example.test'), 'info request notification owed';
  assert pg_temp.fails($q$select public.ambassador_info_request_create('$q$ || a || $q$', 'A second request while one is open', 'owner@example.test')$q$, '%info_request_open%'), 'one open request at a time';
  assert pg_temp.fails($q$select public.ambassador_info_request_create('$q$ || a || $q$', 'short', 'owner@example.test')$q$, '%invalid%'), 'message length enforced';
  a2 := (public.ambassador_apply(u2, 'University of Ibadan', 'NG', '')->>'ambassadorId')::uuid;
  assert pg_temp.fails($q$select public.ambassador_info_respond('$q$ || u2 || $q$', '$q$ || req || $q$', 'I am answering a request that is not mine.')$q$, '%not_found%'), 'cannot answer someone else''s request';
  r := public.ambassador_info_respond(u, req, 'Here is the link: https://example.test/club');
  assert r->>'status' = 'answered' and exists (select 1 from public.ambassador_notifications where idempotency_key = 'info-response:' || req and recipient_kind = 'owner'), 'answer recorded and owner notified';
  assert pg_temp.fails($q$select public.ambassador_info_respond('$q$ || u || $q$', '$q$ || req || $q$', 'Answering twice should not work.')$q$, '%bad_transition%'), 'cannot answer twice';
  assert exists (select 1 from public.ambassador_status_log where ambassador_id = a and note = 'more information requested') and exists (select 1 from public.ambassador_status_log where ambassador_id = a and note = 'information provided'), 'requests and answers are in the audit log';

  -- ── approval: both obligations once, no double approval, onboarding provisioned ──
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'rejected', 'owner@example.test', '')$q$, '%reason_required%'), 'rejection needs a reason';
  -- no live campaign yet: the approval still happens, but readiness is reported as NOT ready, with the failing checks named (never "provisioned" on a mission alone)
  r := public.ambassador_transition(a, 'approved', 'owner@example.test', 'strong plan');
  assert r->>'status' = 'approved' and not (r->'provisioning'->>'ready')::boolean and not (r->'provisioning'->>'provisioned')::boolean, 'approval without a live campaign is not ready: ' || r::text;
  assert (select (c->>'ok')::boolean from jsonb_array_elements(r->'provisioning'->'checks') c where c->>'key' = 'missions') and not (select (c->>'ok')::boolean from jsonb_array_elements(r->'provisioning'->'checks') c where c->>'key' = 'referral_link'), 'mission ok, link missing';
  insert into public.ambassador_campaigns (slug, name, status, created_by) values ('notify-live', 'Notify live', 'live', 'owner@example.test');
  r := public.ambassador_provision(a);                      -- the admin "re-provision" repair: idempotent
  assert (r->>'ready')::boolean and (r->>'provisioned')::boolean, 'provisioning repaired once a campaign is live: ' || r::text;
  assert (select count(*) from public.referral_links where ambassador_id = a and code ~ '^[a-z0-9]{10}$') = 1 and (public.ambassador_provision(a)->>'ready')::boolean, 'one canonical link, and re-provisioning creates no second one';
  assert (select count(*) from public.referral_links where ambassador_id = a) = 1, 'still one link';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type in ('application_approved_ambassador', 'application_approved_owner')) = 2, 'approval creates the ambassador email and the owner confirmation';
  assert exists (select 1 from public.ambassador_notifications where idempotency_key = 'approved:' || a and recipient_email = 'notify-amb@example.test'), 'approval mail goes to the applicant';
  select count(*) into v_before from public.ambassador_notifications where ambassador_id = a;
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a || $q$', 'approved', 'owner@example.test', null)$q$, '%bad_transition%'), 'double approval refused';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a) = v_before, 'double approval creates nothing';
  assert pg_temp.fails($q$select public.ambassador_info_request_create('$q$ || a || $q$', 'Too late for a question now', 'owner@example.test')$q$, '%bad_transition%'), 'no info request after the decision';
  -- an unverified / blocked account is NOT ready even with missions and links
  update auth.users set banned_until = now() + interval '1 day' where id = u;
  assert not (public.ambassador_provision_check(a)->>'ready')::boolean and (select c->>'detail' from jsonb_array_elements(public.ambassador_provision_check(a)->'checks') c where c->>'key' = 'account') = 'account blocked', 'a blocked account is not ready';
  update auth.users set banned_until = null, email = 'changed@example.test' where id = u;
  assert not (public.ambassador_provision_check(a)->>'ready')::boolean, 'an account whose email no longer matches the application is not ready';
  update auth.users set email = 'notify-amb@example.test' where id = u;
  assert (public.ambassador_provision_check(a)->>'ready')::boolean, 'ready again';

  -- ── rejection: reason carried to the applicant mail ──
  perform public.ambassador_transition(a2, 'rejected', 'owner@example.test', 'We only accept applications from students and educators at the moment.');
  assert (select payload->>'reason' from public.ambassador_notifications where idempotency_key = 'rejected:' || a2) like 'We only accept%', 'rejection reason is in the notification';
  assert pg_temp.fails($q$select public.ambassador_transition('$q$ || a2 || $q$', 'rejected', 'owner@example.test', 'again')$q$, '%bad_transition%'), 'rejected is final';

  -- ── read models ──
  r := public.ambassador_admin_detail(a);
  assert r->>'reference' = upper(substr(replace(a::text, '-', ''), 1, 8)) and jsonb_array_length(r->'history') >= 4 and jsonb_array_length(r->'notifications') = 7 and jsonb_array_length(r->'infoRequests') = 1, 'admin detail has history, notifications and requests';
  r := public.ambassador_notification_summary();
  assert (r->>'sent')::int >= 1 and r ? 'permanentlyFailed' and r ? 'bounced', 'summary keys';

  -- ── clients cannot touch any of it ──
  assert not has_table_privilege('anon', 'public.ambassador_notifications', 'select') and not has_table_privilege('authenticated', 'public.ambassador_notifications', 'select'), 'outbox closed to clients';
  assert not has_table_privilege('authenticated', 'public.ambassador_info_requests', 'select') and not has_table_privilege('authenticated', 'public.ambassador_commission_policies', 'select'), 'requests and policies closed to clients';
  assert not has_function_privilege('authenticated', 'public.ambassador_notification_claim(int,uuid)', 'execute') and not has_function_privilege('anon', 'public.ambassador_admin_detail(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.ambassador_info_respond(uuid,uuid,text)', 'execute'), 'functions are service_role only';
  assert has_function_privilege('service_role', 'public.ambassador_notification_claim(int,uuid)', 'execute'), 'service role can run the worker';
end $$;

-- ── commission policy: nothing earns until an owner-approved, referenced, immutable version exists ──
do $$
begin
  assert (select count(*) from public.ambassador_commission_policies) = 0, 'no policy is seeded';
  assert pg_temp.fails($q$insert into public.ambassador_commission_policies (version, status, direct_rate_bps) values ('v1', 'approved', 1000)$q$, '23514'), 'approval needs approver, time and reference';
  assert pg_temp.fails($q$insert into public.ambassador_commission_policies (version, direct_rate_bps) values ('v1', 9000)$q$, '23514'), 'rate is capped at 30%';
  insert into public.ambassador_commission_policies (version, status, direct_rate_bps, approved_by, approved_at, approval_reference) values ('v1', 'approved', 1000, 'owner@example.test', now(), 'Board note 2026-11 + counsel review ref 42');
  assert pg_temp.fails($q$update public.ambassador_commission_policies set direct_rate_bps = 2000 where version = 'v1'$q$, '%approved_version_immutable%'), 'an approved policy never changes its rate';
  update public.ambassador_commission_policies set status = 'retired' where version = 'v1';
  assert (select status from public.ambassador_commission_policies where version = 'v1') = 'retired', 'a policy can be retired';
end $$;

rollback;
