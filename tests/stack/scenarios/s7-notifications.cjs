/* eslint-disable */
'use strict';

/** Scenario 7 - the notification admin page shows provider ACCEPTANCE and DELIVERY separately; delivery changes only through signed provider webhooks. */
module.exports = async function s7({ L, UI, cast, web }) {
  const owner = web.admin.page;
  const URL = `${L.URLS.main}/api/webhooks/email/resend`;
  const msgId = (ambId, ev = 'application_approved_ambassador') => L.val(`select provider_message_id from ambassador_notifications where ambassador_id = ${L.q(ambId)} and event_type = ${L.q(ev)}`);
  const state = (ambId, ev = 'application_approved_ambassador') => L.row(`select status, delivery_state, delivered_at, bounced_at from ambassador_notifications where ambassador_id = ${L.q(ambId)} and event_type = ${L.q(ev)}`);
  const send = (type, emailId, headers) => {
    const raw = JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: emailId, to: ['x@stack.test'] } });
    return L.http(URL, { method: 'POST', body: raw, headers: headers === undefined ? L.svixHeaders(raw) : headers });
  };
  const adaId = msgId(cast.ada.id), chidiId = msgId(cast.chidi.id);
  L.check(adaId && chidiId && L.mails((m) => m.id === adaId).length === 1 && L.mails((m) => m.id === chidiId).length === 1, 'the stored provider message ids are exactly the ids the (captured) provider returned', `${adaId} ${chidiId}`);

  // Acceptance is not delivery: nothing is "delivered" until a webhook says so.
  L.eq(L.num(`select count(*) from ambassador_notifications where delivery_state <> 'unknown'`), 0, 'before any webhook, no notification claims any delivery state (sent = accepted only)');
  await UI.go(owner, `${L.URLS.amb}/admin/notifications`);
  await owner.getByRole('heading', { name: 'Outbox summary' }).waitFor();
  await owner.locator('#notif-filter').selectOption('all');
  await owner.getByRole('columnheader', { name: 'Accepted by provider' }).waitFor();
  const heads = await owner.locator('table thead th').allInnerTexts();
  const hl = heads.map((h) => h.toLowerCase());
  L.check(hl.includes('accepted by provider') && hl.includes('delivery state') && hl.indexOf('accepted by provider') !== hl.indexOf('delivery state'), 'notifications page: "Accepted by provider" and "Delivery state" are two separate columns', heads.join(' | '));
  const adaRow = owner.locator('tbody tr', { hasText: 'Ada Stackwell' }).filter({ hasText: 'approval and activation' });
  const t0 = await adaRow.innerText();
  L.check(/Yes/.test(t0) && /Not confirmed/.test(t0) && /\bsent\b/i.test(t0), 'Ada\'s approval mail row: status sent, accepted Yes, delivery state "Not confirmed"', t0);
  const tiles = async () => Object.fromEntries(await owner.locator('section:has(#sum-title) .stat').evaluateAll((els) => els.map((e) => [e.querySelector('.stat-label').innerText, Number(e.querySelector('.stat-value').innerText.replace(/,/g, ''))])));
  const sum0 = await tiles();
  L.check(sum0['sent (accepted)'] >= 8 && sum0.delivered === 0 && sum0['bounced or spam'] === 0, 'summary: many sent (accepted), 0 delivered, 0 bounced', JSON.stringify(sum0));
  await UI.shot(owner, 'admin-notifications-before');

  // Authenticity: unsigned, wrongly signed, stale, wrong provider -> 404 (the endpoint does not exist for them), and nothing changes.
  const before = JSON.stringify(state(cast.ada.id));
  const raw = JSON.stringify({ type: 'email.delivered', data: { email_id: adaId } });
  const unsigned = await L.http(URL, { method: 'POST', body: raw, headers: { 'Content-Type': 'application/json' } });
  L.eq(unsigned.status, 404, 'an UNSIGNED email.delivered answers 404');
  const wrong = await L.http(URL, { method: 'POST', body: raw, headers: L.svixHeaders(raw, { secret: 'whsec_' + Buffer.from('some other secret entirely!!').toString('base64') }) });
  L.eq(wrong.status, 404, 'an email.delivered signed with the WRONG secret answers 404');
  const stale = await L.http(URL, { method: 'POST', body: raw, headers: L.svixHeaders(raw, { ts: Math.floor(Date.now() / 1000) - 3600 }) });
  L.eq(stale.status, 404, 'a correctly signed but STALE (1 hour old) event answers 404');
  const tampered = await L.http(URL, { method: 'POST', body: raw.replace(adaId, chidiId), headers: L.svixHeaders(raw) });
  L.eq(tampered.status, 404, 'a signed event whose body was tampered with answers 404');
  L.eq((await L.http(`${L.URLS.main}/api/webhooks/email/nope`, { method: 'POST', body: raw, headers: L.svixHeaders(raw) })).status, 404, 'an unknown provider path answers 404');
  L.check(JSON.stringify(state(cast.ada.id)) === before && JSON.stringify(state(cast.chidi.id)).includes('"unknown"'), 'none of the refused calls changed any delivery state');

  // Signed events do change it.
  let r = await send('email.delivered', adaId);
  L.check(r.status === 200 && r.data.matched === true, 'signed email.delivered for Ada\'s message id: 200, matched', `${r.status} ${r.text}`);
  L.check(state(cast.ada.id).delivery_state === 'delivered' && state(cast.ada.id).delivered_at && state(cast.ada.id).status === 'sent', 'database: Ada\'s delivery_state is "delivered" (status stays "sent")', JSON.stringify(state(cast.ada.id)));
  r = await send('email.bounced', chidiId);
  L.check(r.status === 200 && r.data.matched === true && state(cast.chidi.id).delivery_state === 'bounced', 'signed email.bounced for Chidi\'s message id: delivery_state "bounced"', `${r.status} ${r.text} ${JSON.stringify(state(cast.chidi.id))}`);
  r = await send('email.delivered', chidiId);
  L.check(r.status === 200 && state(cast.chidi.id).delivery_state === 'bounced' && state(cast.chidi.id).bounced_at, 'a LATER email.delivered does NOT overwrite the bounce', `${r.status} ${JSON.stringify(state(cast.chidi.id))}`);
  r = await send('email.delivered', adaId);
  L.check(r.status === 200 && state(cast.ada.id).delivery_state === 'delivered', 'replaying email.delivered is harmless (still delivered)');
  r = await send('email.delivered', 're_999999');
  L.check(r.status === 200 && r.data.matched === false, 'an event for a message id that is not ours is acknowledged and ignored (matched:false)', `${r.status} ${r.text}`);
  r = await send('email.opened', adaId);
  L.check(r.status === 200 && r.data.matched === false && state(cast.ada.id).delivery_state === 'delivered', 'an event type we do not track is ignored');

  // The page reflects it, accepted and delivery still separate.
  await owner.reload();
  await owner.getByRole('heading', { name: 'Outbox summary' }).waitFor();
  await owner.locator('#notif-filter').selectOption('all');
  const adaRow2 = owner.locator('tbody tr', { hasText: 'Ada Stackwell' }).filter({ hasText: 'approval and activation' });
  const chidiRow = owner.locator('tbody tr', { hasText: 'Chidi Retryman' }).filter({ hasText: 'approval and activation' });
  await adaRow2.getByText('Delivered', { exact: true }).waitFor();
  const [ta, tc] = [await adaRow2.innerText(), await chidiRow.innerText()];
  L.check(/Yes/.test(ta) && /Delivered/.test(ta) && /\bsent\b/i.test(ta), 'page: Ada\'s row = accepted Yes, delivery "Delivered"', ta);
  L.check(/Yes/.test(tc) && /Bounced/i.test(tc) && /\bsent\b/i.test(tc), 'page: Chidi\'s row = accepted Yes (the provider took it) but delivery "Bounced"', tc);
  const sum1 = await tiles();
  L.check(sum1.delivered === 1 && sum1['bounced or spam'] === 1, 'summary tiles: delivered 1, bounced or spam 1', JSON.stringify(sum1));
  await owner.locator('#notif-filter').selectOption('attention');
  await owner.locator('tbody tr', { hasText: 'Chidi Retryman' }).first().waitFor();
  const filtered = await L.waitFor('the attention filter to apply', async () => (await owner.locator('tbody tr', { hasText: 'Ada Stackwell' }).count()) === 0, { timeout: 8000 }).then(() => true, () => false);
  L.check(filtered && (await owner.locator('tbody tr', { hasText: 'Chidi Retryman' }).count()) >= 1, 'the "needs attention" filter lists the bounced mail and not Ada\'s delivered one', await owner.locator('tbody').innerText());
  await UI.shot(owner, 'admin-notifications-after');

  // Process now (the worker button) and Resend of the bounced mail.
  await owner.getByRole('button', { name: 'Process now' }).click();
  await owner.locator('.alert', { hasText: 'Worker finished' }).waitFor();
  L.check(true, 'page: "Process now" runs the real worker and reports what it did');
  const chidiWelcome = () => L.mails((m) => m.to === cast.chidi.email && m.subject === "You're Approved! Welcome to the Providia Ambassador Network").length;
  L.eq(chidiWelcome(), 1, 'before the resend: one welcome mail to Chidi');
  await owner.getByRole('button', { name: /^Resend: Applicant: approval and activation link for Chidi Retryman/ }).click();
  await owner.locator('.alert', { hasText: 'queued again' }).waitFor();
  await owner.getByRole('button', { name: 'Process now' }).click();
  await L.waitFor('the resent welcome mail to be accepted', () => chidiWelcome() === 2, { timeout: 20_000 });
  L.eq(chidiWelcome(), 2, 'after Resend + Process now: the bounced mail is sent again (2 accepted mails, deliberately)');
};
