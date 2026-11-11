/* eslint-disable */
'use strict';

/** Scenario 6 - commission, refund and payout end to end through the REAL /api/pay/webhook route (Paystack's verify answered by the outbound capture). */
module.exports = async function s6({ L, UI, cast, web, as }) {
  const ada = L.PEOPLE.ada, a = cast.ada.id;
  const [e1, e2, e3, e4] = cast.ada.referred;
  const NGN550 = 550000;
  const REF = { a1: 'pv_stack_a1', b1: 'pv_stack_b1', c1: 'pv_stack_c1', d1: 'pv_stack_d1', p1: 'pv_stack_p1' };
  const owner = web.admin.page, amb = web.ada.page;
  const money = (n) => new RegExp(`${(n / 100).toLocaleString('en', { minimumFractionDigits: 2 }).replace('.', '\\.')}`);
  const ledger = (ref) => L.row(`select id, state, amount_minor, base_minor, rate_bps, policy_version, partner_id, partner_kind, payout_id, payout_reference from commission_ledger where payment_reference = ${L.q(ref)}`);
  const ledgerCount = (ref) => L.num(`select count(*) from commission_ledger where payment_reference = ${L.q(ref)}`);
  const hook = (event, data, o = {}) => {
    const raw = JSON.stringify({ event, data });
    return L.http(`${L.URLS.main}/api/pay/webhook`, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json', ...(o.sig === null ? {} : { 'x-paystack-signature': o.sig || L.paystackSign(raw) }) } });
  };
  const cron = () => L.http(`${L.URLS.main}/api/cron/partners/notifications`, { method: 'POST', headers: { Authorization: `Bearer ${L.SECRETS.cron}` } });
  const adminSession = await as(L.PEOPLE.admin);
  const adaSession = await as(ada);

  // ── the owner's acts, as SQL: an approved commission policy and Ada's level ──
  L.exec(`insert into ambassador_commission_policies (version, status, direct_rate_bps, min_payout_minor, approved_by, approved_at, approval_reference, effective_from)
          values ('stack-v1', 'approved', 1000, 100000, 'owner@stack.test', now(), 'owner sign-off STACK-0001', now() - interval '1 day')`);
  L.exec(`update ambassadors set level_override = 'operator' where id = ${L.q(a)}`);
  const pay = (user, ref) => L.exec(`insert into payments (user_id, reference, amount_kobo, amount_minor, status, months, currency) values (${L.q(user)}, ${L.q(ref)}, ${NGN550}, ${NGN550}, 'pending', 1, 'NGN')`);
  pay(e1, REF.a1); pay(e2, REF.b1); pay(e3, REF.c1); pay(e4, REF.d1); pay(L.PEOPLE.payer.id, REF.p1);
  L.setPaystack({
    [REF.a1]: { amount: NGN550, currency: 'NGN', status: 'success', customer_email: 'referred1@stack.test' },
    [REF.b1]: { amount: NGN550, currency: 'NGN', status: 'success', customer_email: 'referred2@stack.test' },
    [REF.c1]: { amount: NGN550, currency: 'NGN', status: 'success', customer_email: 'referred3@stack.test' },
    [REF.d1]: { amount: 100, currency: 'NGN', status: 'success', customer_email: 'referred4@stack.test' },   // Paystack says 1 NGN, we asked for 5,500
    [REF.p1]: { amount: NGN550, currency: 'NGN', status: 'success', customer_email: L.PEOPLE.payer.email },
  });

  // ── webhook authenticity ──
  const bad = await hook('charge.success', { reference: REF.a1 }, { sig: 'deadbeef'.repeat(16) });
  L.eq(bad.status, 401, 'webhook with a WRONG signature answers 401');
  L.eq((await hook('charge.success', { reference: REF.a1 }, { sig: null })).status, 401, 'webhook with NO signature answers 401');
  const otherKey = require('node:crypto').createHmac('sha512', 'sk_test_some_other_key').update(JSON.stringify({ event: 'charge.success', data: { reference: REF.a1 } })).digest('hex');
  L.eq((await hook('charge.success', { reference: REF.a1 }, { sig: otherKey })).status, 401, 'webhook signed with a different secret answers 401');
  L.check(L.val(`select applied_at from payments where reference = ${L.q(REF.a1)}`) === '' && ledgerCount(REF.a1) === 0, 'the rejected webhooks changed nothing (payment not applied, no commission)');

  // ── a correctly signed charge.success ──
  const ok = await hook('charge.success', { reference: REF.a1 });
  L.eq(ok.status, 200, 'correctly signed charge.success answers 200');
  const p1 = L.row(`select status, applied_at, amount_kobo from payments where reference = ${L.q(REF.a1)}`);
  L.check(p1.status === 'success' && p1.applied_at, 'database: the payment is applied (status success, applied_at set) after Paystack verify', JSON.stringify(p1));
  L.check(L.val(`select coalesce(paid_until, plus_until) from profiles where id = ${L.q(e1)}`) !== '', 'database: the payer\'s Plus window was extended by the real apply function');
  let c1 = ledger(REF.a1);
  L.check(c1 && c1.state === 'held' && c1.amount_minor === 55000 && c1.base_minor === NGN550 && c1.rate_bps === 1000 && c1.partner_kind === 'ambassador' && c1.partner_id === a, 'exactly one commission_ledger row: held, 10% of 550000 = 55000, for Ada', JSON.stringify(c1));
  L.eq(ledgerCount(REF.a1), 1, 'exactly ONE ledger row for the payment');
  L.eq(c1 && c1.policy_version, 'stack-v1', 'the ledger row records the policy version that priced it (stack-v1)');
  await hook('charge.success', { reference: REF.a1 });
  await hook('charge.success', { reference: REF.a1 });
  L.eq(ledgerCount(REF.a1), 1, 'replaying the webhook twice still leaves exactly one ledger row');

  // wrong amount at Paystack; non-referred payer
  const d1 = await hook('charge.success', { reference: REF.d1 });
  L.eq(d1.status, 200, 'webhook for the wrong-amount payment answers 200');
  L.check(L.val(`select status from payments where reference = ${L.q(REF.d1)}`) === 'mismatch' && L.val(`select applied_at from payments where reference = ${L.q(REF.d1)}`) === '' && ledgerCount(REF.d1) === 0, 'a wrong-amount verify applies nothing (status mismatch) and creates NO commission');
  L.check(L.mails((m) => m.to === L.OWNER_EMAIL && /Paystack amount mismatch/.test(m.subject)).length === 1, 'the owner is alerted by mail about the amount mismatch');
  await hook('charge.success', { reference: REF.p1 });
  L.check(L.val(`select applied_at from payments where reference = ${L.q(REF.p1)}`) !== '' && ledgerCount(REF.p1) === 0, 'a payer nobody referred is applied but earns nobody a commission');

  // ── the commission email, through the real notification cron ──
  const cr = await cron();
  L.check(cr.status === 200, 'notification cron answers 200', cr.text.slice(0, 200));
  const commissionMails = () => L.mails((m) => m.to === ada.email && /^A commission of .* was recorded$/.test(m.subject));
  L.eq(commissionMails().length, 1, 'mail: the ambassador received exactly one "A commission of ... was recorded" email after the cron');
  L.check(commissionMails()[0] && money(55000).test(commissionMails()[0].subject), 'the commission email states the real amount (550.00 NGN base -> 55000 minor = 550.00)', commissionMails()[0] && commissionMails()[0].subject);
  await cron();
  L.eq(commissionMails().length, 1, 'running the cron again does not email the commission twice');

  // ── admin approves the commission in the standalone UI ──
  await UI.go(owner, `${L.URLS.amb}/admin/commissions`);
  await owner.getByRole('heading', { name: 'Ledger', exact: true }).waitFor();
  L.check(/All clear/.test(await UI.text(owner, 'main')), 'commissions page: reconciliation is "All clear" with the books as they are');
  await owner.locator('label.check', { hasText: `Select commission ${c1.id}` }).locator('input').check();
  await owner.getByRole('button', { name: 'Approve 1 selected' }).click();
  await owner.getByRole('button', { name: 'Approve commissions' }).click();
  await owner.locator('.alert', { hasText: '1 commission approved' }).waitFor();
  L.eq(ledger(REF.a1).state, 'approved', 'database: the commission is approved by the admin in the UI');
  await UI.shot(owner, 'admin-commissions-approved');

  // ── payout request: locked, below minimum, then a real one ──
  L.exec(`update ambassadors set level_override = 'builder' where id = ${L.q(a)}`);
  let r = await adaSession.api.post('/api/partners/ambassadors/earnings', {});
  L.check(r.status === 422 && r.data.error === 'earnings_locked', 'API: below the earning level a payout request is refused: 422 earnings_locked', `${r.status} ${r.text}`);
  L.exec(`update ambassadors set level_override = 'operator' where id = ${L.q(a)}`);
  r = await adaSession.api.post('/api/partners/ambassadors/earnings', {});
  L.check(r.status === 422 && r.data.error === 'below_minimum', 'API: 550.00 is below the policy minimum of 1,000.00: 422 below_minimum', `${r.status} ${r.text}`);
  await UI.go(amb, `${L.URLS.amb}/dashboard`);
  await amb.getByRole('heading', { name: 'Earnings', exact: true }).waitFor();
  await amb.getByRole('button', { name: 'Request payout' }).click();
  await amb.getByRole('button', { name: 'Send payout request' }).click();
  await amb.locator('dialog .alert', { hasText: 'below the minimum payout' }).waitFor();
  L.check(true, 'mobile UI: requesting below the minimum shows the plain-language refusal and nothing changes');
  await UI.shot(amb, 'ambassador-payout-below-minimum');
  await amb.getByRole('button', { name: 'Cancel' }).click();
  L.eq(L.num(`select count(*) from ambassador_payouts where ambassador_id = ${L.q(a)}`), 0, 'database: no payout row was created by the refused requests');

  // second commission, approved, then the payout request through the ambassador UI
  await hook('charge.success', { reference: REF.b1 });
  await hook('charge.success', { reference: REF.c1 });
  await cron();
  const c2 = ledger(REF.b1), c3 = ledger(REF.c1);
  L.check(c2 && c3 && c2.state === 'held' && c3.state === 'held', 'two more commissions (b1, c1) are held');
  await UI.go(owner, `${L.URLS.amb}/admin/commissions`);
  await owner.getByRole('heading', { name: 'Ledger', exact: true }).waitFor();
  await owner.locator('label.check', { hasText: `Select commission ${c2.id}` }).locator('input').check();   // c1 stays held on purpose: it is refunded later
  await owner.getByRole('button', { name: 'Approve 1 selected' }).click();
  await owner.getByRole('button', { name: 'Approve commissions' }).click();
  await owner.locator('.alert', { hasText: '1 commission approved' }).waitFor();
  await UI.go(amb, `${L.URLS.amb}/dashboard`);
  await amb.getByRole('heading', { name: 'Earnings', exact: true }).waitFor();
  await amb.getByRole('button', { name: 'Request payout' }).click();
  await amb.getByRole('button', { name: 'Send payout request' }).click();
  await amb.locator('.alert', { hasText: 'requested' }).waitFor();
  await UI.shot(amb, 'ambassador-payout-requested');
  const po = L.row(`select id, status, amount_minor, currency from ambassador_payouts where ambassador_id = ${L.q(a)}`);
  L.check(po && po.status === 'requested' && po.amount_minor === 110000 && L.num(`select count(*) from commission_ledger where payout_id = ${L.q(po.id)}`) === 2, 'database: one payout requested for 1,100.00 covering both approved commissions', JSON.stringify(po));
  r = await adaSession.api.post('/api/partners/ambassadors/earnings', {});
  L.check(r.status === 409 && r.data.error === 'nothing_to_pay' || r.status === 409, 'a second request while one is open is refused (409)', `${r.status} ${r.text}`);

  // ── admin approves the payout and records the REAL transfer reference ──
  const TRANSFER = 'TRF/STACK/2026/0001';
  await UI.go(owner, `${L.URLS.amb}/admin/commissions`);
  await owner.getByRole('heading', { name: 'Payout requests', exact: true }).waitFor();
  await owner.getByRole('button', { name: /^Approve payout of .* to Ada Stackwell$/ }).click();
  await owner.getByRole('button', { name: 'Approve payout', exact: true }).click();
  await L.waitFor('payout approved', () => L.val(`select status from ambassador_payouts where id = ${L.q(po.id)}`) === 'approved');
  await owner.getByRole('button', { name: /^Record transfer for payout/ }).click();
  await owner.locator('#payout-ref').fill(TRANSFER);
  await owner.getByLabel('I have already sent this transfer outside Providia.').check();
  await owner.getByRole('button', { name: 'Record as paid', exact: true }).click();
  await L.waitFor('payout paid', () => L.val(`select status from ambassador_payouts where id = ${L.q(po.id)}`) === 'paid');
  await owner.locator('.alert', { hasText: /paid|recorded/i }).first().waitFor().catch(() => undefined);
  await UI.shot(owner, 'admin-payout-paid');
  const paid = L.row(`select status, transfer_reference, paid_by from ambassador_payouts where id = ${L.q(po.id)}`);
  L.check(paid.status === 'paid' && paid.transfer_reference === TRANSFER && paid.paid_by === L.PEOPLE.admin.email, 'database: payout paid, transfer reference stored, attributed to the admin', JSON.stringify(paid));
  L.eq(L.rows(`select state, payout_reference from commission_ledger where payout_id = ${L.q(po.id)} order by id`), [{ state: 'paid', payout_reference: TRANSFER }, { state: 'paid', payout_reference: TRANSFER }], 'database: both commission rows are paid with the same transfer reference');
  const reuse = await adminSession.api.post('/api/partners/admin/commissions', { action: 'payout_paid', payoutId: po.id, transferReference: TRANSFER });
  L.check(reuse.status === 409 || reuse.status === 422, 'recording the same payout again is refused', `${reuse.status} ${reuse.text}`);

  // the payout email (held briefly by design so the payout is complete before it is described)
  const due = L.val(`select next_attempt_at > now() from ambassador_notifications where idempotency_key = ${L.q('payout:' + po.id)}`);
  L.eq(due, 't', 'the payout email is intentionally held back for a minute (design), then...');
  L.exec(`update ambassador_notifications set next_attempt_at = now() - interval '1 minute' where idempotency_key = ${L.q('payout:' + po.id)}`);
  await cron();
  const payoutMails = L.mails((m) => m.to === ada.email && /^Your Providia payout of .* was processed$/.test(m.subject));
  L.eq(payoutMails.length, 1, 'mail: the ambassador received exactly one payout email');
  L.check(payoutMails[0] && payoutMails[0].html.includes(TRANSFER), 'the payout email carries the real transfer reference', payoutMails[0] && L.stripHtml(payoutMails[0].html).slice(0, 300));
  await UI.go(amb, `${L.URLS.amb}/dashboard`);
  await amb.getByRole('heading', { name: 'Earnings', exact: true }).waitFor();
  const earn = await UI.text(amb, 'section:has(#earn-title)');
  L.check(/Paid/.test(earn) && earn.includes(TRANSFER), 'mobile UI: the ambassador\'s payout history shows Paid and the transfer reference', earn.slice(0, 600));
  await UI.shot(amb, 'ambassador-earnings-paid');

  // ── refunds ──
  const rf = await hook('refund.processed', { transaction_reference: REF.c1 });
  L.eq(rf.status, 200, 'signed refund.processed for the held commission payment answers 200');
  L.check(L.val(`select refunded_at from payments where reference = ${L.q(REF.c1)}`) !== '', 'database: the payment is marked refunded');
  L.eq(ledger(REF.c1).state, 'reversed', 'database: the unpaid commission on the refunded payment is REVERSED');
  let recon = (await adminSession.api.get('/api/partners/admin/commissions')).data.reconciliation;
  const find = (rec, key) => (rec.findings || []).find((f) => f.key === key);
  L.eq(find(recon, 'refunded_not_reversed') && find(recon, 'refunded_not_reversed').count, 0, 'reconciliation: no live commission remains on the refunded payment');
  L.eq(await (async () => { await hook('refund.processed', { transaction_reference: REF.c1 }); return ledgerCount(REF.c1); })(), 1, 'replaying the refund changes nothing (still one ledger row)');

  const rf2 = await hook('refund.processed', { transaction_reference: REF.a1 });
  L.eq(rf2.status, 200, 'signed refund.processed for the ALREADY PAID commission\'s payment answers 200');
  recon = (await adminSession.api.get('/api/partners/admin/commissions')).data.reconciliation;
  const aLedger = ledger(REF.a1);
  const clawAction = L.rows(`select kind, title, severity, status from admin_actions where kind = 'commission_clawback'`);
  const full = L.row(`select state, payout_reference, paid_at, payout_id, clawback_resolved_at from commission_ledger where payment_reference = ${L.q(REF.a1)}`);
  L.check(full.state === 'reversed' && full.payout_reference === TRANSFER && full.paid_at && full.payout_id === po.id && full.clawback_resolved_at === null, 'database: the refunded paid commission is "reversed" with its payout evidence intact (payout_reference, paid_at, payout_id) and no clawback resolution yet', JSON.stringify(full));
  L.check(clawAction.some((c) => c.title.includes(REF.a1) && c.status === 'open' && c.severity === 'high'), 'the refund raised a high-severity "commission_clawback" action in the main admin queue (admin_actions)', JSON.stringify(clawAction));
  const count = (rec, key) => { const f = find(rec, key); return f ? f.count : 0; };
  L.eq(count(recon, 'clawback_outstanding'), 1, 'reconciliation (API): clawback_outstanding = 1 (reversed after being paid, unresolved)');
  L.check((find(recon, 'clawback_outstanding').sample || []).includes(String(aLedger.id)), 'the clawback_outstanding sample names that ledger row', JSON.stringify(find(recon, 'clawback_outstanding')));
  L.eq(count(recon, 'refunded_not_reversed'), 0, 'reconciliation: refunded_not_reversed = 0 (no still-live commission on a refunded payment)');
  L.eq(count(recon, 'payout_total_mismatch'), 0, 'reconciliation: NO payout_total_mismatch (the paid payout still reconciles with all attached rows)');
  L.check(recon.ok === false, 'reconciliation overall is not ok while a clawback is owed', JSON.stringify(recon).slice(0, 200));
  const ledgerApi = (await adminSession.api.get('/api/partners/admin/commissions?state=reversed')).data;
  const apiRow = (ledgerApi.rows || []).find((r) => r.id === aLedger.id);
  L.check(apiRow && apiRow.paidThenReversed === true && !apiRow.clawbackResolvedAt, 'ledger API: the row carries paidThenReversed = true and no clawback resolution', JSON.stringify(apiRow));

  // The standalone Commissions page: the clawback-owed panel (another agent is adding it; use it when it exists).
  await UI.go(owner, `${L.URLS.amb}/admin/commissions`);
  await owner.getByRole('heading', { name: 'Reconciliation', exact: true }).waitFor();
  const hasPanel = await L.waitFor('the clawback panel on the Commissions page', async () => { await owner.reload(); await owner.waitForLoadState('networkidle'); return /clawback/i.test(await UI.text(owner, 'main')); }, { timeout: 6000, interval: 500 }).then(() => true, () => false);
  if (hasPanel) {
    const txt = await UI.text(owner, 'main');
    L.check(/clawback/i.test(txt) && txt.includes(REF.a1.slice(0, 8)) || /Ada Stackwell/.test(txt), 'the standalone Commissions page shows the clawback-owed panel for Ada\'s refunded paid commission', txt.replace(/\s+/g, ' ').slice(0, 400));
    L.check(!/Payout amount differs/.test(txt), 'the page no longer shows a misleading "Payout amount differs" finding');
    await UI.shot(owner, 'admin-clawback-panel');
  } else {
    L.apiOnly('standalone Commissions page: clawback-owed panel', 'the page has no clawback panel yet; asserted through GET /api/partners/admin/commissions above');
    await UI.shot(owner, 'admin-reconciliation-clawback');
  }

  // Resolution (real API; the UI control is not part of this step until the page lands).
  const resolve = (note) => adminSession.api.post('/api/partners/admin/commissions', { action: 'clawback_resolve', id: aLedger.id, note });
  let rs = await resolve('short');
  L.check(rs.status >= 400 && rs.status < 500 && ['invalid', 'reason_required'].includes(rs.data && rs.data.error), 'a too-short clawback note is refused (reason required)', `${rs.status} ${rs.text}`);
  L.eq(L.val(`select clawback_resolved_at from commission_ledger where id = ${aLedger.id}`), '', 'database: the refused note resolved nothing');
  rs = await resolve('Recovered by offsetting against the next payout, ref STACK-CB-1');
  L.check(rs.status === 200 && rs.data.ok === true, 'a valid clawback note (>= 10 chars) resolves it: 200', `${rs.status} ${rs.text}`);
  const res = L.row(`select clawback_resolved_by, clawback_note, state from commission_ledger where id = ${aLedger.id}`);
  L.check(res.clawback_resolved_by === L.PEOPLE.admin.email && /STACK-CB-1/.test(res.clawback_note) && res.state === 'reversed', 'database: resolution recorded with the admin email and the note; row stays reversed', JSON.stringify(res));
  rs = await resolve('Trying to resolve this a second time, should be refused');
  L.check(rs.status === 409 && rs.data.error === 'bad_transition', 'resolving twice is refused: 409 bad_transition', `${rs.status} ${rs.text}`);
  recon = (await adminSession.api.get('/api/partners/admin/commissions')).data.reconciliation;
  L.check(count(recon, 'clawback_outstanding') === 0 && recon.ok === true, 'reconciliation: clawback_outstanding cleared and the books are all clear', JSON.stringify(recon.findings.filter((f) => f.count > 0)));
  await UI.go(owner, `${L.URLS.amb}/admin/commissions`);
  await owner.getByRole('heading', { name: 'Reconciliation', exact: true }).waitFor();
  L.check(/All clear/.test(await UI.text(owner, 'section:has(#recon-title)')), 'the Commissions page shows "All clear" after the resolution');
  await UI.shot(owner, 'admin-reconciliation-resolved');
};
