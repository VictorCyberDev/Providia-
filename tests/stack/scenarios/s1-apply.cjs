/* eslint-disable */
'use strict';
/** Scenario 1 - sign in on the STANDALONE origin (against the shim), apply through the real form, prove the real cross-origin preflight. */
module.exports = async function s1({ L, UI, cast, web }) {
  const ada = L.PEOPLE.ada;
  const w = await UI.open('mobile', 'ada');
  web.ada = w;
  const { page, ctx } = w;
  w.net = await UI.watchNetwork(ctx, page);

  // Signed out, the apply page asks for a sign-in.
  await UI.go(page, `${L.URLS.amb}/apply`);
  L.check(/Sign in to apply/.test(await UI.text(page)), 'signed out, /apply asks the person to sign in', await UI.text(page));
  await UI.shot(page, 'apply-signed-out');

  await UI.signIn(page, ada, '/apply');
  const aboutYou = await page.getByRole('heading', { name: 'About you' }).waitFor().then(() => true, () => false);
  L.check(aboutYou, 'after the real sign-in form, the apply form opens (step 1 "About you")', await UI.text(page));
  L.eq(await page.locator('#f-email').inputValue(), ada.email, 'the form email is locked to the verified account email');

  // Step 1
  await page.locator('#f-institution').fill('University of Stackville');
  await page.locator('#f-country').fill('Nigeria');
  await page.locator('#f-role').fill('Student leader');
  await page.locator('#f-program').fill('Computer Science');
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 2
  await page.getByRole('heading', { name: 'Your reach' }).waitFor();
  await page.locator('#f-primaryChannel').fill('WhatsApp groups');
  await page.locator('#f-audienceSize').fill('300 students in a group chat');
  await page.locator('#f-profileUrl').fill('https://example.test/ada');
  await page.locator('#f-heardAbout').fill('A friend');
  await page.getByRole('button', { name: 'Continue' }).click();
  // Step 3
  await page.getByRole('heading', { name: 'Your plan' }).waitFor();
  const body = L.applicationBody(ada.name, ada.email, 'University of Stackville');
  await page.locator('#f-experience').fill(body.experience);
  await page.locator('#f-motivation').fill(body.motivation);
  await page.locator('#f-first30Days').fill(body.first30Days);
  await UI.shot(page, 'apply-step3-mobile');

  const posted = page.waitForResponse((r) => r.url() === `${L.URLS.main}/api/partners/ambassadors` && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Submit application' }).click();
  const post = await posted;
  L.eq(post.status(), 201, 'the cross-origin POST /api/partners/ambassadors succeeded (201 Created)');
  const ph = await post.allHeaders();
  L.eq(ph['access-control-allow-origin'], L.URLS.amb, 'the POST response allows exactly the standalone origin');
  L.check(ph['access-control-allow-credentials'] === undefined, 'the POST response does not allow credentials', JSON.stringify(ph));
  await page.getByRole('heading', { name: 'Application received' }).waitFor();
  await UI.shot(page, 'apply-received-mobile');

  // The browser's own preflight, from the Chromium network stack (CDP), not from a script.
  const pre = w.net.preflights('/api/partners/ambassadors').filter((r) => new URL(r.url).pathname === '/api/partners/ambassadors');
  L.check(pre.length > 0, 'the browser made a REAL cross-origin preflight (OPTIONS) to /api/partners/ambassadors', `saw ${w.net.all().filter((r) => r.method === 'OPTIONS').length} OPTIONS in total`);
  const p0 = pre.find((r) => /POST/.test(r.reqHeaders['access-control-request-method'] || '')) || pre[0];
  if (p0) {
    L.eq(p0.status, 204, `preflight answered 204 (request-method: ${p0.reqHeaders['access-control-request-method']}, request-headers: ${p0.reqHeaders['access-control-request-headers']})`);
    L.eq(p0.resHeaders['access-control-allow-origin'], L.URLS.amb, 'preflight Access-Control-Allow-Origin is exactly http://localhost:3301');
    L.check(p0.resHeaders['access-control-allow-credentials'] === undefined, 'preflight has NO Access-Control-Allow-Credentials', JSON.stringify(p0.resHeaders));
    L.check(/authorization/i.test(p0.resHeaders['access-control-allow-headers'] || ''), 'preflight allows the Authorization header', p0.resHeaders['access-control-allow-headers']);
    L.check(/POST/.test(p0.resHeaders['access-control-allow-methods'] || ''), 'preflight allows POST', p0.resHeaders['access-control-allow-methods']);
  }

  // Database: exactly one application, status applied.
  const amb = L.row(`select id, status, applicant_email, institution from ambassadors where user_id = ${L.q(ada.id)}`);
  L.check(amb && amb.status === 'applied', 'one ambassadors row exists with status "applied"', JSON.stringify(amb));
  L.eq(L.num(`select count(*) from ambassadors where user_id = ${L.q(ada.id)}`), 1, 'exactly one ambassadors row for the applicant');
  cast.ada = { id: amb.id, userId: ada.id, name: ada.name, email: ada.email, body };
  cast.ada.reference = (await page.locator('.stat-value').first().innerText()).trim();

  // Exactly 2 notification rows (owner + applicant), then both are sent (the request's own fast path or the recovery worker).
  L.eq(L.num(`select count(*) from ambassador_notifications where ambassador_id = ${L.q(amb.id)}`), 2, 'exactly 2 notification rows were written with the application');
  L.eq(L.rows(`select event_type from ambassador_notifications where ambassador_id = ${L.q(amb.id)} order by event_type`).map((r) => r.event_type), ['application_received_applicant', 'application_received_owner'], 'the two rows are the owner alert and the applicant acknowledgement');
  await L.waitFor('both application mails sent', () => L.num(`select count(*) from ambassador_notifications where ambassador_id = ${L.q(amb.id)} and status = 'sent'`) === 2, { timeout: 30_000 });

  const ownerSubject = `New Providia Ambassador Application — ${ada.name}`;
  const ownerMail = L.mails((m) => m.to === L.OWNER_EMAIL && m.subject === ownerSubject);
  L.eq(ownerMail.length, 1, `OWNER_EMAIL received exactly one "${ownerSubject}"`);
  L.check(ownerMail[0] && ownerMail[0].html.includes(amb.id), 'the owner mail contains the application id', amb.id);
  L.check(ownerMail[0] && ownerMail[0].html.includes(`/admin/people/ambassadors/${amb.id}?review=1`), 'the owner mail links to /admin/people/ambassadors/<id>?review=1', ownerMail[0] && L.stripHtml(ownerMail[0].html).slice(0, 300));
  const ack = L.mails((m) => m.to === ada.email && m.subject === 'We received your Providia Ambassador application');
  L.eq(ack.length, 1, 'the applicant received exactly one acknowledgement');
  L.check(ack[0] && ack[0].from.includes('@providia.app') && L.stripHtml(ack[0].html).length > 100, 'the acknowledgement is a real rendered email from a providia.app address');

  // A second submit creates nothing: at the API (same Bearer the site uses) and in the UI.
  const { api } = await (async () => { const s = await L.signIn(ada); return { api: L.apiClient(s.access_token) }; })();
  const snapshot = () => ({ a: L.num('select count(*) from ambassadors'), n: L.num('select count(*) from ambassador_notifications'), m: L.mailLog().length });
  const before = snapshot();
  const again = await api.post('/api/partners/ambassadors', body);
  L.check(again.status === 200 && again.data && again.data.created === false, 'a second submit answers 200 with created:false', `${again.status} ${again.text}`);
  L.check(await L.staysEqual(snapshot, 2000) && JSON.stringify(snapshot()) === JSON.stringify(before), 'a second submit created no application, no notification and sent no mail', JSON.stringify({ before, after: snapshot() }));
  await UI.go(page, `${L.URLS.amb}/apply`);
  L.check(/You have already applied/.test(await UI.text(page)), 'reopening /apply in the UI says "You have already applied"', await UI.text(page));
  await UI.shot(page, 'apply-already-applied');
};
