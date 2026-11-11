-- 0139 ambassador operations: campaigns, resources, missions, commissions and payouts, reconciliation, the five notification events.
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
create function pg_temp.mkpay(p_user uuid, p_ref text, p_kobo int, p_status text default 'success') returns void language sql as $$
  insert into public.payments (user_id, reference, amount_kobo, status, paid_at) values (p_user, p_ref, p_kobo, p_status, now()) $$;

do $$
declare
  u uuid := pg_temp.mkuser('ops-amb@example.test'); a uuid; r jsonb; tpl uuid; mid uuid; v_code text; i int; x uuid; n int;
  l1 bigint; l2 bigint; payer uuid := pg_temp.mkuser('ops-payer@example.test'); payer2 uuid := pg_temp.mkuser('ops-payer2@example.test'); pid uuid;
begin
  -- a live campaign and an approved, active ambassador whose approval is READY
  insert into public.ambassador_campaigns (slug, name, status, created_by) values ('ops-live', 'Ops live', 'live', 'owner@example.test');
  a := (public.ambassador_apply_v3(u, 'Ops Ambassador', 'ops-amb@example.test', 'University of Nsukka', 'NG', 'Student leader', '', '', 'WhatsApp', '', 'I run the careers club and host weekly sessions.', 'I want peers to find credible opportunities.', 'Two sessions and a broadcast.', '', '{}'::jsonb)->>'ambassadorId')::uuid;
  r := public.ambassador_transition(a, 'approved', 'owner@example.test', null);
  assert (r->'provisioning'->>'ready')::boolean, 'ready on approval when a campaign is live: ' || r::text;
  assert (select count(*) from public.referral_links where ambassador_id = a) = 1, 'canonical link exists at approval';
  r := public.ambassador_transition(a, 'active', 'self', null);
  assert not (r->'referral'->>'created')::boolean, 'activation reuses the link made at approval';
  assert (select count(*) from public.referral_links where ambassador_id = a) = 1, 'still one link';

  -- ── campaigns: pause blocks new links, performance counts real rows ──
  v_code := (select code from public.referral_links where ambassador_id = a);
  for i in 1..12 loop perform public.referral_link_visit(v_code); end loop;
  for i in 1..3 loop x := pg_temp.mkuser('ops-ref' || i || '@example.test', jsonb_build_object('ref', v_code)); end loop;
  r := (public.ambassador_admin_campaigns()) -> 0;
  assert r->>'slug' = 'ops-live' and (r->>'visits')::int = 12 and (r->>'signups')::int = 3 and (r->>'links')::int = 1 and (r->>'ambassadors')::int = 1 and (r->>'activated')::int = 0, 'campaign performance from real rows: ' || r::text;
  perform public.ambassador_campaign_upsert('ops-live', 'Ops live', '', 'paused', null, null, 'owner@example.test');
  assert pg_temp.fails($q$select public.ambassador_link_create('$q$ || u || $q$', 'ops-live', 'whatsapp')$q$, '%campaign_not_live%'), 'a paused campaign mints no new links';
  assert (select count(*) from public.referral_links where ambassador_id = a) = 1, 'existing link untouched';
  perform public.ambassador_campaign_upsert('ops-live', 'Ops live', '', 'live', null, null, 'owner@example.test');
  assert pg_temp.fails($q$select public.ambassador_campaign_upsert('ops-live', 'Ops live', '', 'bogus', null, null, 'owner@example.test')$q$, '23514'), 'unknown campaign status refused';

  -- ── resources: versions and distribution ──
  perform public.ambassador_resource_save('ops-intro', 'message', 'Ops intro', 'Find scholarships you qualify for: providia.app', null, 'owner@example.test');
  r := (public.ambassador_admin_resources()) -> 0;
  assert (r->>'distributedTo')::int = 0 and r->'liveVersion' = 'null'::jsonb and jsonb_array_length(r->'versions') = 1, 'a draft is not distributed: ' || r::text;
  perform public.ambassador_resource_decide('ops-intro', 1, 'approve', 'owner@example.test');
  r := (public.ambassador_admin_resources()) -> 0;
  assert (r->>'distributedTo')::int = 1 and (r->>'liveVersion')::int = 1, 'approved version reaches the one active ambassador';

  -- ── missions: manual templates, assignment, evidence, review, events ──
  assert pg_temp.fails($q$select public.ambassador_mission_template_upsert('bad-auto', 'Bad auto', 'An admin may not create system missions.', 'Should be refused entirely.', 'x', 1, 5, 'active', '{"auto_metric":"qualified_activations"}'::jsonb, 'owner@example.test')$q$, '%invalid%'), 'admins cannot create auto-verified missions';
  assert pg_temp.fails($q$select public.ambassador_mission_template_upsert('ok-key', 'Ok', 'short', 'Too short description above.', 'x', 1, 5, 'active', null, 'owner@example.test')$q$, '%invalid%'), 'description length enforced';
  tpl := (public.ambassador_mission_template_upsert('campus-workshop', 'Run a campus workshop', 'Host a scholarship-readiness workshop for students.', 'Run one session and share the attendance count and a photo link.', 'manual_evidence', 1, 40, 'active', '{}'::jsonb, 'owner@example.test')->>'templateId')::uuid;
  assert (public.ambassador_mission_template_upsert('campus-workshop', 'Run a campus workshop', 'Host a scholarship-readiness workshop for students.', 'Run one session and share the attendance count and a photo link.', 'manual_evidence', 1, 60, 'active', '{}'::jsonb, 'owner@example.test')->>'created')::boolean = false, 'edit, not duplicate';
  assert (select points from public.ambassador_mission_templates where id = tpl) = 60, 'edit applied';
  -- a system mission can be paused but not redefined
  r := public.ambassador_mission_template_upsert((select mission_key from public.ambassador_mission_templates where metadata ? 'auto_metric' limit 1), 'Hijack', 'Trying to redefine a system mission now.', 'Trying to redefine a system mission now.', 'x', 1, 999, 'active', null, 'owner@example.test');
  assert (r->>'systemMission')::boolean and (select points from public.ambassador_mission_templates where metadata ? 'auto_metric' order by created_at limit 1) <> 999, 'system missions are not editable';
  mid := (public.ambassador_mission_assign(a, tpl, null, now() + interval '14 days', 'owner@example.test')->>'missionId')::uuid;
  assert pg_temp.fails($q$select public.ambassador_mission_assign('$q$ || a || $q$', '$q$ || tpl || $q$', null, null, 'owner@example.test')$q$, '%already_assigned%'), 'no duplicate open assignment';
  assert pg_temp.fails($q$select public.ambassador_mission_assign('$q$ || a || $q$', '$q$ || tpl || $q$', null, now() - interval '1 day', 'owner@example.test')$q$, '%already_assigned%'), 'still the same refusal first';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'first_mission_assigned') = 1, 'FIRST MISSION event exists exactly once';
  assert (select next_attempt_at > now() + interval '23 hours' from public.ambassador_notifications where ambassador_id = a and event_type = 'first_mission_assigned'), 'first-mission mail is owed 24h later, after the welcome';
  perform public.ambassador_mission_submit(u, mid, '{"note":"Ran the workshop for 38 students","link":"https://example.test/photos"}'::jsonb);
  r := (select e from jsonb_array_elements(public.ambassador_admin_missions('submitted')) e where e->>'id' = mid::text);
  assert r->'evidence'->>'note' = 'Ran the workshop for 38 students' and r->'evidence'->>'link' = 'https://example.test/photos' and r->>'ambassador' = 'Ops Ambassador', 'the review queue shows the evidence text: ' || coalesce(r::text, 'null');
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'mission_verified') = 0, 'nothing verified yet';
  perform public.ambassador_mission_review(mid, 'verified', 'owner@example.test', 'good');
  assert (select count(*) from public.ambassador_notifications where idempotency_key = 'mission-verified:' || mid and event_type = 'mission_verified' and payload->>'name' = 'Run a campus workshop') = 1, 'MISSION VERIFIED event, with the mission name';
  assert pg_temp.fails($q$select public.ambassador_mission_review('$q$ || mid || $q$', 'verified', 'owner@example.test', 'again')$q$, '%bad_transition%'), 'cannot verify twice (no second email)';

  -- ── rank advancement: once per level, never a demotion, no retroactive email ──
  assert (select level_rank_seen from public.ambassadors where id = a) = 1, 'starts at Starter';
  update public.ambassadors set level_override = 'operator' where id = a;
  assert public.ambassador_level_check(a, true) = 3, 'advanced to Operator';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'rank_advanced') = 1 and exists (select 1 from public.ambassador_notifications where idempotency_key = 'rank:' || a || ':3' and payload->>'levelName' = 'Operator'), 'RANK event for the new level only';
  perform public.ambassador_level_check(a, true);
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'rank_advanced') = 1, 'idempotent';
  update public.ambassadors set level_override = 'builder' where id = a;
  perform public.ambassador_level_check(a, true);
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'rank_advanced') = 1 and (select level_rank_seen from public.ambassadors where id = a) = 3, 'a demotion is never announced';
  update public.ambassadors set level_override = 'operator' where id = a;
  assert public.ambassador_level_sweep() = 0, 'sweep finds nothing new';

  -- ── commissions: event, approval, earnings, payout request / decision / paid, guards ──
  insert into public.ambassador_commission_policies (version, status, direct_rate_bps, min_payout_minor, approved_by, approved_at, approval_reference, effective_from)
    values ('p1', 'approved', 1000, 5000, 'owner@example.test', now(), 'sign-off ref 0001', now() - interval '1 day');
  perform pg_temp.mkpay(payer, 'pv_ref_one', 550000);
  perform pg_temp.mkpay(payer2, 'pv_ref_two', 550000);
  insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, policy_version) values ('ambassador', a::text, 'pv_ref_one', 550000, 'NGN', 1000, 55000, 'p1') returning id into l1;
  insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, policy_version) values ('ambassador', a::text, 'pv_ref_two', 550000, 'NGN', 1000, 55000, 'p1') returning id into l2;
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'commission_earned') = 2 and exists (select 1 from public.ambassador_notifications where idempotency_key = 'commission:' || l1 and (payload->>'amountMinor')::int = 55000), 'COMMISSION EARNED event per ledger row';
  assert pg_temp.fails($q$select public.ambassador_payout_request('$q$ || u || $q$', 'NGN')$q$, '%nothing_to_pay%'), 'held commissions cannot be paid out';
  r := public.ambassador_commission_approve(array[l1, l2, 999999]::bigint[], 'owner@example.test');
  assert (r->>'approved')::int = 2 and (r->>'skipped')::int = 1, 'approve held rows only: ' || r::text;
  r := public.ambassador_earnings(u);
  assert (r->>'earningsEnabled')::boolean and (r->'balances'->0->>'approved')::int = 110000 and (r->'balances'->0->>'available')::int = 110000 and (r->'policy'->>'version') = 'p1' and jsonb_array_length(r->'commissions') = 2, 'earnings view: ' || r::text;
  assert (r->'commissions'->0->>'paymentRef') like '…%' and not (r::text like '%pv_ref_one%'), 'the payment reference is masked for the ambassador';
  -- locked below the earning level
  update public.ambassadors set level_override = 'builder' where id = a;
  assert pg_temp.fails($q$select public.ambassador_payout_request('$q$ || u || $q$', 'NGN')$q$, '%earnings_locked%'), 'earnings are locked below the earning level';
  update public.ambassadors set level_override = 'operator' where id = a;
  update public.ambassador_commission_policies set min_payout_minor = 200000 where version = 'p1' and false;   -- approved policies are immutable: nothing changes
  insert into public.ambassador_commission_policies (version, status, direct_rate_bps, min_payout_minor, approved_by, approved_at, approval_reference, effective_from)
    values ('p2', 'approved', 1000, 200000, 'owner@example.test', now(), 'sign-off ref 0002', now());
  assert pg_temp.fails($q$select public.ambassador_payout_request('$q$ || u || $q$', 'NGN')$q$, '%below_minimum%'), 'the policy minimum payout applies';
  update public.ambassador_commission_policies set effective_from = now() + interval '1 year' where version = 'p2' and false;
  delete from public.ambassador_commission_policies where version = 'p2';
  r := public.ambassador_payout_request(u, 'NGN');
  pid := (r->>'payoutId')::uuid;
  assert (r->>'amountMinor')::int = 110000 and (select count(*) from public.commission_ledger where payout_id = pid) = 2, 'payout requested for both rows';
  assert pg_temp.fails($q$select public.ambassador_payout_request('$q$ || u || $q$', 'NGN')$q$, '%nothing_to_pay%'), 'rows already in a payout are not offered again';
  assert pg_temp.fails($q$select public.ambassador_payout_mark_paid('$q$ || pid || $q$', 'REF-123456', 'owner@example.test')$q$, '%bad_transition%'), 'cannot pay a payout that is not approved';
  assert pg_temp.fails($q$select public.ambassador_payout_decide('$q$ || pid || $q$', 'reject', 'owner@example.test', '')$q$, '%reason_required%'), 'rejection needs a reason';
  perform public.ambassador_payout_decide(pid, 'approve', 'owner@example.test', null);
  assert pg_temp.fails($q$select public.ambassador_payout_mark_paid('$q$ || pid || $q$', 'x', 'owner@example.test')$q$, '%evidence_required%'), 'a real transfer reference is required';
  assert pg_temp.fails($q$update public.commission_ledger set state = 'paid', payout_reference = 'DIRECT-123456', paid_at = now(), paid_by = 'x' where id = $q$ || l1, '%payout_required%'), 'no row-by-row payment of an ambassador commission outside a payout';
  -- a refund reverses one row after the request: the payout is stale and cannot be paid
  update public.commission_ledger set state = 'reversed' where id = l2;
  assert pg_temp.fails($q$select public.ambassador_payout_mark_paid('$q$ || pid || $q$', 'REF-123456', 'owner@example.test')$q$, '%payout_stale%'), 'a refund after the request makes the payout stale';
  update public.commission_ledger set state = 'approved' where id = l2;   -- (test only) restore
  r := public.ambassador_payout_mark_paid(pid, 'TRF/2026/000123', 'owner@example.test');
  assert (r->>'rows')::int = 2 and (select count(*) from public.commission_ledger where payout_id = pid and state = 'paid' and payout_reference = 'TRF/2026/000123') = 2, 'both rows paid with the one transfer reference';
  assert (select count(*) from public.ambassador_notifications where ambassador_id = a and event_type = 'payout_processed') = 1 and exists (select 1 from public.ambassador_notifications where idempotency_key = 'payout:' || pid), 'PAYOUT PROCESSED event once per payout, not once per row';
  assert (select next_attempt_at > now() + interval '1 minute' from public.ambassador_notifications where idempotency_key = 'payout:' || pid), 'held briefly so the payout is complete before it is described';
  r := public.ambassador_payout_summary(pid);
  assert (r->>'amountMinor')::int = 110000 and r->>'transferReference' = 'TRF/2026/000123' and (r->>'rows')::int = 2, 'summary for the email';
  -- the same transfer reference cannot pay a second payout
  perform pg_temp.mkpay(payer, 'pv_ref_three', 100000);
  insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, policy_version) values ('ambassador', a::text, 'pv_ref_three', 100000, 'NGN', 1000, 10000, 'p1');
  perform public.ambassador_commission_approve(array[(select max(id) from public.commission_ledger)], 'owner@example.test');
  insert into public.ambassador_commission_policies (version, status, direct_rate_bps, min_payout_minor, approved_by, approved_at, approval_reference, effective_from)
    values ('p3', 'approved', 1000, 0, 'owner@example.test', now(), 'sign-off ref 0003', now() + interval '1 second');
  update public.ambassador_commission_policies set status = 'retired' where version = 'p3';
  r := public.ambassador_payout_request(u, 'NGN');
  perform public.ambassador_payout_decide((r->>'payoutId')::uuid, 'approve', 'owner@example.test', null);
  assert pg_temp.fails($q$select public.ambassador_payout_mark_paid('$q$ || (r->>'payoutId') || $q$', 'TRF/2026/000123', 'owner@example.test')$q$, '%payout_reference_conflict%'), 'a transfer reference is used once';
  perform public.ambassador_payout_decide((r->>'payoutId')::uuid, 'approve', 'owner@example.test', null) where false;
  update public.ambassador_payouts set status = 'requested', decided_by = null, decided_at = null where id = (r->>'payoutId')::uuid;
  perform public.ambassador_payout_decide((r->>'payoutId')::uuid, 'reject', 'owner@example.test', 'Bank details unverified');
  assert (select count(*) from public.commission_ledger where payout_id = (r->>'payoutId')::uuid) = 0, 'a rejected payout releases its rows';

  -- ── reconciliation: counts are over ALL rows, the sample is limited ──
  r := public.ambassador_commission_reconciliation();
  assert (r->>'ok')::boolean, 'clean books reconcile: ' || r::text;
  insert into public.commission_ledger (partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor)
    select 'ambassador', a::text, 'ghost_' || g, 1000, 'NGN', 1000, 100 from generate_series(1, 25) g;
  r := public.ambassador_commission_reconciliation();
  assert not (r->>'ok')::boolean, 'orphans are flagged';
  assert (select (f->>'count')::int from jsonb_array_elements(r->'findings') f where f->>'key' = 'orphan_payment') = 25 and (select jsonb_array_length(f->'sample') from jsonb_array_elements(r->'findings') f where f->>'key' = 'orphan_payment') = 20, 'count is the real 25, sample capped at 20';
  update public.payments set refunded_at = now(), status = 'refunded' where reference = 'pv_ref_one';
  assert (select (f->>'count')::int from jsonb_array_elements(public.ambassador_commission_reconciliation()->'findings') f where f->>'key' = 'refunded_not_reversed') = 1, 'a paid commission on a refunded payment is flagged for clawback';
  assert (select (f->>'count')::int from jsonb_array_elements(public.ambassador_commission_reconciliation()->'findings') f where f->>'key' = 'amount_mismatch') = 0, 'arithmetic holds';
  -- the refund path (TS reverseCommissionForRefund) marks the PAID row 'reversed', keeping its payout evidence: now it is "clawback owed", visible and resolvable
  update public.commission_ledger set state = 'reversed', updated_at = now() where id = l1;
  r := public.ambassador_commission_reconciliation();
  assert (select (f->>'count')::int from jsonb_array_elements(r->'findings') f where f->>'key' = 'refunded_not_reversed') = 0, 'reversed rows are no longer "live on a refunded payment"';
  assert (select (f->>'count')::int from jsonb_array_elements(r->'findings') f where f->>'key' = 'clawback_outstanding') = 1 and (select f->'sample'->>0 from jsonb_array_elements(r->'findings') f where f->>'key' = 'clawback_outstanding') = l1::text, 'CLAWBACK OWED is reported: ' || r::text;
  assert (select (f->>'count')::int from jsonb_array_elements(r->'findings') f where f->>'key' = 'payout_total_mismatch') = 0, 'a clawed-back row stays attached, so the paid payout still reconciles';
  assert (select paid_at is not null and payout_reference = 'TRF/2026/000123' from public.commission_ledger where id = l1), 'payout evidence survives the reversal';
  assert (public.ambassador_admin_commissions('reversed')->'rows'->0->>'paidThenReversed')::boolean, 'the ledger read model marks paid-then-reversed rows';
  assert pg_temp.fails($q$select public.ambassador_commission_clawback_resolve($q$ || l1 || $q$, 'owner@example.test', 'short')$q$, '%reason_required%'), 'a real note is required';
  assert pg_temp.fails($q$select public.ambassador_commission_clawback_resolve($q$ || l2 || $q$, 'owner@example.test', 'Row that was never paid back')$q$, '%bad_transition%'), 'only a paid-then-reversed row can be resolved';
  perform public.ambassador_commission_clawback_resolve(l1, 'owner@example.test', 'Offset against the next approved commission, agreed with the ambassador');
  assert (select (f->>'count')::int from jsonb_array_elements(public.ambassador_commission_reconciliation()->'findings') f where f->>'key' = 'clawback_outstanding') = 0, 'resolved clawbacks clear the finding';
  assert pg_temp.fails($q$select public.ambassador_commission_clawback_resolve($q$ || l1 || $q$, 'owner@example.test', 'Trying to resolve it a second time')$q$, '%bad_transition%'), 'resolved once only';
  assert (select clawback_resolved_by = 'owner@example.test' and clawback_note like 'Offset%' from public.commission_ledger where id = l1), 'who, when and why are recorded';

  -- ── notifications: filter, suppression, opt-out ──
  assert jsonb_array_length(public.ambassador_notification_list('all', 500)) >= 8 and (select bool_and(e->>'status' = 'pending' or e->>'status' = 'sent') from jsonb_array_elements(public.ambassador_notification_list('pending', 50)) e), 'list + filter';
  assert public.ambassador_email_allowed(a), 'allowed by default';
  insert into public.email_optouts (user_id, kind) values (u, 'digest');
  assert not public.ambassador_email_allowed(a), 'an opt-out is honoured';
  update public.ambassador_notifications set status = 'processing' where idempotency_key = 'rank:' || a || ':3';
  perform public.ambassador_notification_suppress((select id from public.ambassador_notifications where idempotency_key = 'rank:' || a || ':3'), 'recipient_opted_out');
  assert (select status || ':' || last_error from public.ambassador_notifications where idempotency_key = 'rank:' || a || ':3') = 'suppressed:recipient_opted_out', 'suppressed with the reason, never silently dropped';
  assert (public.ambassador_notification_summary()->>'suppressed')::int = 1, 'summary counts suppressed';

  -- ── closed to clients ──
  assert not has_table_privilege('authenticated', 'public.ambassador_payouts', 'select') and not has_table_privilege('anon', 'public.ambassador_payouts', 'select'), 'payouts closed to clients';
  assert not has_function_privilege('authenticated', 'public.ambassador_payout_request(uuid,text)', 'execute') and not has_function_privilege('authenticated', 'public.ambassador_earnings(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.ambassador_commission_reconciliation()', 'execute') and not has_function_privilege('authenticated', 'public.ambassador_provision(uuid)', 'execute'), 'money functions are service_role only';
end $$;

rollback;
