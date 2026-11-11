/* eslint-disable */
'use strict';

/** Scenario 4 - the mail provider fails during an approval; the obligation survives, the UI says so, the cron recovers it exactly once. */
module.exports = async function s4({ L, UI, cast, web, as }) {
  const chidi = L.PEOPLE.chidi;
  const APPROVED_SUBJECT = "You're Approved! Welcome to the Providia Ambassador Network";
  const { page } = web.admin;

  const cs = await as(chidi);
  const applied = await cs.api.post('/api/partners/ambassadors', L.applicationBody(chidi.name, chidi.email, 'Stack Institute of Retries'));
  L.eq(applied.status, 201, 'third applicant applied: 201');
  const id = L.val(`select id from ambassadors where user_id = ${L.q(chidi.id)}`);
  cast.chidi = { id, email: chidi.email, name: chidi.name };
  await L.waitFor('chidi application mails sent', () => L.num(`select count(*) from ambassador_notifications where ambassador_id = ${L.q(id)} and status = 'sent'`) === 2);

  // The provider is down for the next send (control file read by the outbound capture).
  L.setMailControl({ failNext: 1, status: 503 });
  await UI.go(page, `${L.URLS.amb}/admin/${id}`);
  await page.getByRole('heading', { name: 'Chidi Retryman' }).waitFor();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm approval' }).click();
  const warn = page.locator('.alert', { hasText: 'not fully complete' });
  await warn.waitFor();
  const text = await warn.innerText();
  L.check(/approval email to the ambassador has not been accepted by the email provider yet/i.test(text) || /not been accepted by the email provider/i.test(text), 'UI says the approval mail is NOT sent: "has not been accepted by the email provider yet"', text);
  L.check(!/emails were accepted by the provider/i.test(text), 'UI does not claim the emails were accepted', text);
  await UI.shot(page, 'admin-approve-provider-down');

  const n = L.row(`select status, attempt_count, last_error, provider_message_id, accepted_at from ambassador_notifications where ambassador_id = ${L.q(id)} and event_type = 'application_approved_ambassador'`);
  L.check(n && n.status === 'retry_scheduled' && n.attempt_count === 1, 'database: the approval mail is retry_scheduled with attempts = 1', JSON.stringify(n));
  L.check(n && n.accepted_at === null && n.provider_message_id === null && /503/.test(n.last_error || ''), 'database: not accepted, no provider id, last_error records http_503', JSON.stringify(n));
  L.eq(L.mails((m) => m.to === chidi.email && m.subject === APPROVED_SUBJECT).length, 0, 'mail: nothing was accepted for the applicant (the provider refused it)');
  L.eq(L.mailAttempts((m) => m.to === chidi.email && m.subject === APPROVED_SUBJECT && m.ok === false && m.status === 503).length, 1, 'mail: exactly one 503 attempt was made');
  L.eq(L.val(`select status from ambassadors where id = ${L.q(id)}`), 'approved', 'the decision itself still stands (a mail failure never undoes an approval)');
  const owner = L.row(`select status from ambassador_notifications where ambassador_id = ${L.q(id)} and event_type = 'application_approved_owner'`);
  L.check(owner && owner.status !== 'sent', 'the owner confirmation waits for the applicant mail (not sent while it is failing)', JSON.stringify(owner));
  // the page's own email table agrees
  await page.reload();
  await page.waitForLoadState('networkidle');
  const rows = await page.locator('section:has(#mail-title) tbody tr', { hasText: 'approval and activation' }).innerText();
  L.check(/retry scheduled/i.test(rows) && /\bNo\b/.test(rows) && /1 \/ 6/.test(rows), 'the admin email table shows "retry scheduled", accepted "No", attempts 1 / 6', rows);

  // Cron: without the secret there is nothing there.
  for (const [what, h] of [['without a secret', []], ['with a wrong secret', ['-H', 'Authorization: Bearer wrong-secret']]]) {
    for (const m of ['POST', 'GET']) {
      const r = L.curl(['-X', m, `${L.URLS.main}/api/cron/partners/notifications`, ...h]);
      L.eq(r.status, 404, `cron /api/cron/partners/notifications ${m} ${what} answers 404`);
    }
  }

  // Recovery: the provider is back, the retry time passes, the cron (with the secret) sends it exactly once.
  L.setMailControl({});
  L.exec(`update ambassador_notifications set next_attempt_at = now() - interval '1 minute' where ambassador_id = ${L.q(id)} and status in ('retry_scheduled','pending')`);
  const cron = await L.http(`${L.URLS.main}/api/cron/partners/notifications`, { method: 'POST', headers: { Authorization: `Bearer ${L.SECRETS.cron}` } });
  L.check(cron.status === 200 && cron.data && cron.data.ok === true && cron.data.report.sent >= 1, 'cron with the CRON_SECRET bearer answers 200 and reports sends', `${cron.status} ${cron.text.slice(0, 300)}`);
  const sent = L.row(`select status, attempt_count, provider, provider_message_id from ambassador_notifications where ambassador_id = ${L.q(id)} and event_type = 'application_approved_ambassador'`);
  L.check(sent && sent.status === 'sent' && sent.attempt_count === 2 && sent.provider === 'resend' && sent.provider_message_id, 'database: the approval mail is now sent on attempt 2 with a provider message id', JSON.stringify(sent));
  L.eq(L.mails((m) => m.to === chidi.email && m.subject === APPROVED_SUBJECT).length, 1, 'mail: the welcome email was accepted exactly once');
  await L.waitFor('owner confirmation sent', () => L.val(`select status from ambassador_notifications where ambassador_id = ${L.q(id)} and event_type = 'application_approved_owner'`) === 'sent', { timeout: 15_000 }).catch(() => undefined);
  // The owner confirmation may be deferred 120s once; pull it forward like the retry and run the cron again.
  if (L.val(`select status from ambassador_notifications where ambassador_id = ${L.q(id)} and event_type = 'application_approved_owner'`) !== 'sent') {
    L.exec(`update ambassador_notifications set next_attempt_at = now() - interval '1 minute' where ambassador_id = ${L.q(id)} and status = 'pending'`);
    await L.http(`${L.URLS.main}/api/cron/partners/notifications`, { method: 'POST', headers: { Authorization: `Bearer ${L.SECRETS.cron}` } });
  }
  L.eq(L.mails((m) => m.to === L.OWNER_EMAIL && m.subject === 'Ambassador approved — Chidi Retryman').length, 1, 'mail: the owner confirmation was accepted exactly once');
  // A second cron run finds nothing to resend.
  const again = await L.http(`${L.URLS.main}/api/cron/partners/notifications`, { method: 'POST', headers: { Authorization: `Bearer ${L.SECRETS.cron}` } });
  L.check(again.data && again.data.report.sent === 0, 'a second cron run sends nothing more (no duplicates)', again.text.slice(0, 200));
  L.eq(L.mails((m) => m.to === chidi.email && m.subject === APPROVED_SUBJECT).length, 1, 'mail: still exactly one welcome email after the second run');
  await page.reload();
  await page.waitForLoadState('networkidle');
  const after = await page.locator('section:has(#mail-title) tbody tr', { hasText: 'approval and activation' }).innerText();
  L.check(/\bsent\b/.test(after) && /2 \/ 6/.test(after), 'the admin email table now shows sent, attempts 2 / 6', after);
  await UI.shot(page, 'admin-chidi-recovered');
};
