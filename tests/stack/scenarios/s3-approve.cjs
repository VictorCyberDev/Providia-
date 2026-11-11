/* eslint-disable */
'use strict';

/** Scenario 3 - the admin works the queue on the standalone site: first an approval with NO live campaign (must report not-ready), then Ada's real approval. */
module.exports = async function s3({ L, UI, cast, web, as }) {
  const A = L.PEOPLE.admin;
  const w = await UI.open('desktop', 'admin');
  web.admin = w;
  const { page } = w;
  const APPROVED_SUBJECT = "You're Approved! Welcome to the Providia Ambassador Network";
  const stage = (id) => L.val(`select status from ambassadors where id = ${L.q(id)}`);
  const row = (label) => page.locator('section:has(#prov-title) tr', { hasText: label });

  await UI.signIn(page, A, '/admin');
  await page.getByRole('heading', { name: 'Review queue' }).waitFor();
  await page.getByText('Ada Stackwell').first().waitFor();
  L.check(true, 'the confirmed admin signs in on the standalone site and sees the review queue with the new application');
  await UI.shot(page, 'admin-queue');

  // ── The owner pauses the only live campaign through the real Campaigns page ──
  await UI.go(page, `${L.URLS.amb}/admin/campaigns`);
  await page.getByRole('button', { name: 'Pause Ambassador evergreen' }).click();
  await page.getByRole('button', { name: 'Pause campaign' }).click();
  await L.waitFor('campaign paused in the database', () => L.val(`select status from ambassador_campaigns where slug = ${L.q(L.CAMPAIGN)}`) === 'paused');
  L.check(true, 'campaigns page: the owner paused the only live campaign (database says paused)');
  await UI.shot(page, 'admin-campaign-paused');

  // ── Applicant B (Bola) applies through the real API route (same call the site makes) ──
  const bola = L.PEOPLE.bola;
  const bolaSession = await as(bola);
  const applied = await bolaSession.api.post('/api/partners/ambassadors', L.applicationBody(bola.name, bola.email, 'Federal Polytechnic Nocampus'));
  L.eq(applied.status, 201, 'second applicant (no-campaign case) applied: 201');
  cast.bola = { id: applied.data && L.val(`select id from ambassadors where user_id = ${L.q(bola.id)}`), email: bola.email, name: bola.name };
  await L.waitFor('bola application mails sent', () => L.num(`select count(*) from ambassador_notifications where ambassador_id = ${L.q(cast.bola.id)} and status = 'sent'`) === 2);

  // ── Approve with NO live campaign: the UI must say "not ready" and name the failing checks ──
  await UI.go(page, `${L.URLS.amb}/admin/${cast.bola.id}`);
  await page.getByRole('heading', { name: 'Bola Nocampus' }).waitFor();
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm approval' }).click();
  const notComplete = page.locator('.alert', { hasText: 'not fully complete' });
  await notComplete.waitFor();
  const report = await notComplete.innerText();
  L.check(/Decision recorded, but it is not fully complete/.test(report), 'with no live campaign the UI does NOT claim success: "Decision recorded, but it is not fully complete"', report);
  L.check(/A campaign is live/.test(report), 'the report names the failing check "A campaign is live"', report);
  L.check(/A canonical referral link exists/.test(report), 'the report names the failing check "A canonical referral link exists"', report);
  L.check(!/every onboarding check passed/i.test(report), 'the report does not contain the all-green sentence', report);
  L.eq(stage(cast.bola.id), 'approved', 'the decision itself is recorded (status approved)');
  L.eq(L.num(`select count(*) from referral_links where ambassador_id = ${L.q(cast.bola.id)}`), 0, 'no referral link exists without a live campaign');
  await page.getByText('Not ready', { exact: true }).waitFor();
  L.check(await row('A campaign is live').getByText('Fail').isVisible(), 'provisioning panel: "Not ready", and the row "A campaign is live" shows Fail');
  L.check(await row('A canonical referral link exists').getByText('Fail').isVisible(), 'provisioning panel: the row "A canonical referral link exists" shows Fail');
  await UI.shot(page, 'admin-approve-not-ready');

  // ── The owner publishes the campaign again; Re-provision repairs Bola ──
  await UI.go(page, `${L.URLS.amb}/admin/campaigns`);
  await page.getByRole('button', { name: 'Publish Ambassador evergreen' }).click();
  await L.waitFor('campaign live again', () => L.val(`select status from ambassador_campaigns where slug = ${L.q(L.CAMPAIGN)}`) === 'live');
  await UI.go(page, `${L.URLS.amb}/admin/${cast.bola.id}`);
  await page.getByRole('button', { name: 'Re-provision' }).click();
  await page.locator('.alert', { hasText: 'Every required check now passes' }).waitFor();
  L.check(true, 'after publishing the campaign, Re-provision reports "Every required check now passes"');
  L.eq(L.num(`select count(*) from referral_links where ambassador_id = ${L.q(cast.bola.id)}`), 1, 'Re-provision created exactly one canonical referral link for Bola');

  // ── Ada: the real approval ──
  await UI.go(page, `${L.URLS.amb}/admin/${cast.ada.id}`);
  await page.getByRole('heading', { name: 'Ada Stackwell' }).waitFor();
  const detail = await UI.text(page, 'body');
  L.check(detail.includes('University of Stackville') && detail.includes(cast.ada.body.motivation) && detail.includes(cast.ada.body.first30Days), 'admin detail shows the full application (institution, motivation, first 30 days)');
  const emails = await page.locator('section:has(#mail-title) tbody tr').allInnerTexts();
  L.check(emails.length === 2 && emails.every((t) => /sent/i.test(t)), 'admin detail shows the email table with the 2 application mails, both sent', emails.join(' | '));
  L.check(emails.every((t) => /\bYes\b/.test(t) && /Not confirmed/.test(t)), 'the email table shows provider acceptance (Yes) and delivery state (Not confirmed) in separate columns', emails.join(' | '));
  await UI.shot(page, 'admin-detail-ada');

  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  const confirm = page.getByRole('button', { name: 'Confirm approval' });
  await confirm.dblclick();       // an impatient double click
  const done = page.locator('.alert', { hasText: 'Approved. The emails were accepted by the provider and every onboarding check passed' });
  await done.waitFor();
  L.check(true, 'UI reports completion honestly: "Approved. The emails were accepted by the provider and every onboarding check passed."');
  await page.getByText('Ready', { exact: true }).first().waitFor();
  const pass = await page.locator('section:has(#prov-title) tbody tr').evaluateAll((trs) => trs.map((t) => ({ label: t.cells[0].innerText, required: t.cells[1].innerText, result: t.cells[2].innerText })));
  L.check(pass.length >= 7 && pass.filter((r) => r.required === 'Yes').length >= 7 && pass.filter((r) => r.required === 'Yes').every((r) => r.result === 'Pass'), 'every REQUIRED provisioning check is green when a campaign is live', JSON.stringify(pass));
  L.record('PASS', `note: the optional check "Approved resources exist" is ${(pass.find((r) => /resources/i.test(r.label)) || {}).result} (the seed approves no resources; it is not required and the UI shows it as Not met, not as failure)`);
  await UI.shot(page, 'admin-approved-ada');

  const a = cast.ada.id;
  L.eq(stage(a), 'approved', 'database: Ada is approved');
  L.eq(L.val(`select decided_by from ambassadors where id = ${L.q(a)}`), A.email, 'database: the decision is attributed to the admin email');
  L.eq(L.num(`select count(*) from ambassador_missions where ambassador_id = ${L.q(a)}`), 1, 'database: exactly 1 mission assigned');
  L.eq(L.num(`select count(*) from referral_links where ambassador_id = ${L.q(a)} and revoked_at is null and campaign = ${L.q(L.CAMPAIGN)}`), 1, 'database: exactly 1 canonical referral link on the live campaign');

  const welcome = L.mails((m) => m.to === L.PEOPLE.ada.email && m.subject === APPROVED_SUBJECT);
  L.eq(welcome.length, 1, `mail: the applicant received exactly one "${APPROVED_SUBJECT}"`);
  L.check(welcome[0] && welcome[0].html.includes(`${L.URLS.amb}/status`) && /Activate My Ambassador Workspace/.test(welcome[0].html), 'the welcome mail links to the standalone workspace and has the activation button', welcome[0] && L.stripHtml(welcome[0].html).slice(0, 200));
  const ownerOk = L.mails((m) => m.to === L.OWNER_EMAIL && m.subject === 'Ambassador approved — Ada Stackwell');
  L.eq(ownerOk.length, 1, 'mail: the owner received exactly one approval confirmation');
  L.check(ownerOk[0] && !/Action needed/.test(ownerOk[0].subject), 'the owner confirmation is the all-clear version (no "Action needed")');

  // Double click / replays: still exactly one set of mails; concurrent re-approvals are refused by the state machine.
  const adminSession = await as(A);
  const race = await Promise.all([1, 2].map(() => adminSession.api.post('/api/partners/admin/ambassadors', { action: 'transition', id: a, to: 'approved' })));
  L.check(race.every((r) => r.status === 409 && r.data && r.data.error === 'bad_transition'), 'two concurrent re-approvals are both refused: 409 bad_transition', JSON.stringify(race.map((r) => [r.status, r.text])));
  const count = () => ({ welcome: L.mails((m) => m.to === L.PEOPLE.ada.email && m.subject === APPROVED_SUBJECT).length, owner: L.mails((m) => m.to === L.OWNER_EMAIL && m.subject === 'Ambassador approved — Ada Stackwell').length, rows: L.num(`select count(*) from ambassador_notifications where ambassador_id = ${L.q(a)} and event_type like 'application_approved%'`) });
  L.check(await L.staysEqual(count, 2000) && JSON.stringify(count()) === JSON.stringify({ welcome: 1, owner: 1, rows: 2 }), 'double-click + concurrent replays: still exactly ONE welcome mail, ONE owner confirmation, TWO approval notification rows', JSON.stringify(count()));
  L.eq(L.num(`select count(*) from ambassador_status_log where ambassador_id = ${L.q(a)} and to_status = 'approved'`), 1, 'database: exactly one "approved" entry in the status log');
};
