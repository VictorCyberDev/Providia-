/* eslint-disable */
'use strict';

const REF_USER = (n) => `00000000-0000-4000-8000-0000000000e${n}`;

/** Scenario 5 - Ada (mobile) activates, uses her canonical link, and her dashboard shows k-anonymous numbers that match the database. */
module.exports = async function s5({ L, UI, cast, web, as }) {
  const ada = L.PEOPLE.ada;
  const w = web.ada;
  const { page, ctx } = w;
  const a = cast.ada.id;
  const stat = (label) => page.locator('.stat', { has: page.locator('.stat-label', { hasText: new RegExp(`^${label}$`) }) }).locator('.stat-value');

  // ── status page says approved, she activates ──
  await UI.go(page, `${L.URLS.amb}/status`);
  await page.getByRole('heading', { name: 'You are approved' }).waitFor();
  L.check(/Approved/.test(await UI.text(page)), 'mobile: the status page shows her application as approved');
  await UI.shot(page, 'ambassador-status-approved');
  await page.getByRole('button', { name: 'Activate my workspace' }).click();
  await page.waitForURL((u) => u.pathname === '/dashboard');
  await page.getByRole('heading', { name: /Hello, Ada/ }).waitFor();
  L.eq(L.val(`select status from ambassadors where id = ${L.q(a)}`), 'active', 'database: activating moved her to active');
  L.check(L.val(`select activated_at from ambassadors where id = ${L.q(a)}`) !== '', 'database: activated_at is set');
  L.eq(L.num(`select count(*) from referral_links where ambassador_id = ${L.q(a)} and revoked_at is null`), 1, 'database: activation reused the canonical link (still exactly one)');

  // ── the dashboard loads with her link ──
  await page.getByRole('heading', { name: 'Your referral links' }).waitFor();
  const code = L.val(`select code from referral_links where ambassador_id = ${L.q(a)} and revoked_at is null`);
  const link = `${L.URLS.main}/join/${code}`;
  cast.ada.code = code;
  L.eq((await page.locator('.link-url').first().innerText()).trim(), link, 'mobile dashboard shows her canonical link http://localhost:3300/join/<code>');
  await UI.shot(page, 'ambassador-dashboard-mobile');
  const dashHeaders = [];
  page.on('response', (r) => { if (r.url().startsWith(L.URLS.amb)) dashHeaders.push(r); });

  // ── open the link in the same browser: redirect, cookie, counter ──
  const visitsBefore = L.num(`select coalesce(sum(v.visits),0) from referral_link_visits v join referral_links l on l.id = v.link_id where l.ambassador_id = ${L.q(a)}`);
  const jp = await ctx.newPage();
  const hops = [];
  jp.on('response', (r) => { if (r.url().includes('/join/')) hops.push(r); });
  await jp.goto(link, { waitUntil: 'load' });
  L.eq(hops.length, 1, 'the invite link answered once');
  const hop = hops[0];
  const hh = await hop.allHeaders();
  L.check(hop.status() >= 300 && hop.status() < 400 && hh.location && new URL(hh.location, link).pathname === '/signup' && new URL(hh.location, link).searchParams.get('ref') === code, `/join/<code> redirects to /signup?ref=<code> (${hop.status()} -> ${hh.location})`);
  L.eq(`${new URL(jp.url()).origin}${new URL(jp.url()).pathname}`, `${L.URLS.main}/signup`, 'the browser ended up on the main app sign-up page');
  L.check(/pv_ref=/.test(hh['set-cookie'] || ''), 'the redirect response (from localhost:3300) sets the pv_ref cookie', hh['set-cookie']);
  const cookie = (await ctx.cookies(L.URLS.main)).find((c) => c.name === 'pv_ref');
  L.check(cookie && cookie.value === code && cookie.domain === 'localhost' && cookie.path === '/' && cookie.sameSite === 'Lax' && !cookie.httpOnly === true, 'pv_ref cookie: value = code, host-only on localhost, path /, SameSite=Lax', JSON.stringify(cookie));
  L.check(cookie && cookie.expires > Date.now() / 1000 + 25 * 86400, 'pv_ref cookie lasts about 30 days', cookie && String(cookie.expires));
  await jp.close();
  await UI.go(page, `${L.URLS.amb}/dashboard`);
  const ambSetCookies = [];
  for (const r of dashHeaders) { const h = await r.allHeaders().catch(() => ({})); if (h['set-cookie']) ambSetCookies.push(h['set-cookie']); }
  L.eq(ambSetCookies, [], 'the standalone site (3301) never set a cookie (the only cookie is the main app\'s pv_ref; note localhost cookies are per host, not per port)');
  L.eq(L.num(`select coalesce(sum(v.visits),0) from referral_link_visits v join referral_links l on l.id = v.link_id where l.ambassador_id = ${L.q(a)}`), visitsBefore + 1, 'database: referral_link_visits counted exactly one visit');
  await page.getByRole('heading', { name: 'Your links in numbers' }).waitFor();
  L.eq((await stat('link visits').innerText()).trim(), String(visitsBefore + 1), 'dashboard: "link visits" equals the database counter');

  // ── k-anonymity, phase A: four referred users (below k = 5) via the real signup trigger ──
  const mkRef = (ns) => ns.forEach((n) => L.exec(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data, created_at) values (${L.q(REF_USER(n))}, 'referred${n}@stack.test', 'Stack-pass-1!', jsonb_build_object('ref', ${L.q(code)}, 'full_name', 'Referred ${n}'), now())`));
  mkRef([1, 2, 3, 4]);
  const expected = () => ({
    signups: L.num(`select count(*) from referral_attributions where ambassador_id = ${L.q(a)} and status in ('pending','activated')`),
    activated: L.num(`select count(*) from referral_attributions where ambassador_id = ${L.q(a)} and status = 'activated'`),
    outcomes: L.num(`select count(distinct referred_id) from referral_funnel_events where ambassador_id = ${L.q(a)} and kind = 'outcome'`),
  });
  const shown = (n) => (n < 5 ? 'fewer than 5' : String(n));
  L.eq(expected().signups, 4, 'database: four referred sign-ups are attributed to her link by the signup trigger');
  const alice = await as(ada);
  await UI.go(page, `${L.URLS.amb}/dashboard`);
  await page.getByRole('heading', { name: 'Your links in numbers' }).waitFor();
  L.eq((await stat('signups').innerText()).trim(), 'fewer than 5', 'dashboard: 4 sign-ups are HIDDEN ("fewer than 5"), not shown as 4 or 0');
  const raw = await alice.api.get('/api/partners/ambassadors');
  L.check(raw.data.dashboard.totals.signups.suppressed === true && raw.data.dashboard.totals.signups.count === null && !JSON.stringify(raw.data.dashboard).includes('referred1@stack.test') && !JSON.stringify(raw.data.dashboard).includes(REF_USER(1)), 'API: the suppressed cell carries no number, and no referred person (email or id) appears in the response', JSON.stringify(raw.data.dashboard).slice(0, 300));
  await UI.shot(page, 'ambassador-dashboard-k-hidden');

  // ── phase B: six users; age them, confirm email, activation behaviours exactly as tests/sql/partners-ambassadors.sql ──
  mkRef([5, 6]);
  const ids = [1, 2, 3, 4, 5, 6].map(REF_USER);
  L.exec(`update referral_attributions set signed_up_at = now() - interval '3 days' where ambassador_id = ${L.q(a)}`);
  L.exec(`update auth.users set email_confirmed_at = now() where id in (${ids.map(L.q).join(',')})`);
  // behaviours for 1-5 (saved opportunity + application started); users 1-4 also consent to anonymous outcomes with a submitted application
  const state = (consent, status) => JSON.stringify({ saved: ['s'], applications: [{ oppId: 's', status }], consents: { anonImprove: { on: consent } } });
  [1, 2, 3, 4].forEach((n) => L.exec(`insert into user_state (user_id, state) values (${L.q(REF_USER(n))}, ${L.q(state(true, 'submitted'))}::jsonb)`));
  L.exec(`insert into user_state (user_id, state) values (${L.q(REF_USER(5))}, ${L.q(state(false, 'in-progress'))}::jsonb)`);
  // the REAL cron: wrong secret first
  L.eq(L.curl(['-X', 'POST', `${L.URLS.main}/api/partners/cron/evaluate`, '-H', 'Authorization: Bearer nope']).status, 404, 'cron /api/partners/cron/evaluate with a wrong secret answers 404');
  const ev = await L.http(`${L.URLS.main}/api/partners/cron/evaluate`, { method: 'POST', headers: { Authorization: `Bearer ${L.SECRETS.cron}` } });
  L.check(ev.status === 200 && ev.data.ok === true, 'cron /api/partners/cron/evaluate with the CRON_SECRET answers 200', `${ev.status} ${ev.text.slice(0, 300)}`);
  const exp = expected();
  L.eq(exp, { signups: 6, activated: 5, outcomes: 4 }, 'database after the real evaluation: 6 sign-ups, 5 activated (user 6 has no behaviours), 4 outcomes (consent + submitted)');

  await UI.go(page, `${L.URLS.amb}/dashboard`);
  await page.getByRole('heading', { name: 'Your links in numbers' }).waitFor();
  L.eq((await stat('signups').innerText()).trim(), shown(exp.signups), `dashboard: sign-ups shown at 6 (>= k) = "${shown(exp.signups)}"`);
  L.eq((await stat('became active').innerText()).trim(), shown(exp.activated), `dashboard: became active shown at 5 (exactly k) = "${shown(exp.activated)}"`);
  L.eq((await stat('outcomes').innerText()).trim(), shown(exp.outcomes), 'dashboard: outcomes (4, below k) stay HIDDEN while the other tiles are shown');
  const fn = JSON.parse(L.val(`select public.ambassador_dashboard(${L.q(ada.id)})`));
  L.check(fn.totals.signups.count === 6 && fn.totals.activated.count === 5 && fn.totals.outcomes.suppressed === true, 'the database function behind the API agrees with the tables and with the screen', JSON.stringify(fn.totals));
  const table = await page.locator('table').first().innerText();
  L.check(/Campus/i.test(table) && /ambassador-evergreen/.test(table) && /\b6\b/.test(table) && /\b5\b/.test(table) && /fewer than 5/.test(table), 'the channel/campaign breakdown table shows the same k-anonymous cells', table);
  await UI.shot(page, 'ambassador-dashboard-k-shown');
  cast.ada.referred = ids;
};
