/* eslint-disable */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { signJwt } = require('../supabase-shim.cjs');

/** Every route.ts under src/app/api/partners/admin, as URL paths ([id] -> a uuid), so "every admin route" is derived, not remembered. */
function adminRoutes(root) {
  const base = path.join(root, 'src', 'app', 'api', 'partners', 'admin');
  const out = [];
  (function walk(dir, url) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(dir, e.name), `${url}/${e.name.replace(/^\[.+\]$/, '00000000-0000-4000-8000-000000000000')}`);
      else if (e.name === 'route.ts') out.push(url);
    }
  })(base, '/api/partners/admin');
  return out.sort();
}

/** Scenario 2 - CORS and authorisation negatives, with curl (what a plain HTTP client / another site sees) and one browser probe. */
module.exports = async function s2({ L, UI, web }) {
  const MAIN = L.URLS.main, AMB = L.URLS.amb, EVIL = 'http://evil.test';
  const payer = await L.signIn(L.PEOPLE.payer);   // a real, verified, NON-admin account
  const admin = await L.signIn(L.PEOPLE.admin);
  const acao = (r) => r.headers['access-control-allow-origin'];

  // ── a hostile origin gets no CORS grant on the two paths named in the brief (and on every other opened path) ──
  const paths = ['/api/partners/ambassadors', '/api/partners/admin/commissions', '/api/partners/admin/notifications', '/api/partners/ambassadors/earnings'];
  for (const p of paths) {
    const pre = L.curl(['-X', 'OPTIONS', `${MAIN}${p}`, '-H', `Origin: ${EVIL}`, '-H', 'Access-Control-Request-Method: POST', '-H', 'Access-Control-Request-Headers: authorization,content-type']);
    L.check(acao(pre) === undefined && pre.headers['access-control-allow-credentials'] === undefined, `Origin ${EVIL}: preflight to ${p} gets NO Access-Control-Allow-Origin`, JSON.stringify(pre.headers));
    const tok = p.includes('/admin/') ? admin.access_token : payer.access_token;
    const get = L.curl([`${MAIN}${p}`, '-H', `Origin: ${EVIL}`, '-H', `Authorization: Bearer ${tok}`]);
    L.check(acao(get) === undefined && get.headers['access-control-allow-credentials'] === undefined, `Origin ${EVIL}: authenticated GET ${p} (status ${get.status}) carries NO Access-Control-Allow-Origin`, JSON.stringify(get.headers));
  }
  // control: the allowed origin does get exactly itself back, never a wildcard
  const ok = L.curl(['-X', 'OPTIONS', `${MAIN}/api/partners/admin/commissions`, '-H', `Origin: ${AMB}`, '-H', 'Access-Control-Request-Method: POST']);
  L.check(ok.status === 204 && acao(ok) === AMB && acao(ok) !== '*' && ok.headers['access-control-allow-credentials'] === undefined, 'control: the standalone origin gets exactly its own origin back, no wildcard, no credentials', JSON.stringify(ok.headers));
  const other = L.curl(['-X', 'OPTIONS', `${MAIN}/api/partners/admin/commissions`, '-H', 'Origin: http://localhost:3999', '-H', 'Access-Control-Request-Method: POST']);
  L.check(acao(other) === undefined, 'another localhost port that is not in AMBASSADOR_APP_ORIGINS gets nothing', JSON.stringify(other.headers));
  // a path outside the opened set is not opened to the standalone origin either
  const closed = L.curl([`${MAIN}/api/pay/start`, '-X', 'OPTIONS', '-H', `Origin: ${AMB}`, '-H', 'Access-Control-Request-Method: POST']);
  L.check(acao(closed) === undefined, 'a non-ambassador API path (/api/pay/start) is not opened to the standalone origin', JSON.stringify(closed.headers));

  // ── no Authorization header -> 401 ──
  const writes = L.num('select (select count(*) from ambassadors) + (select count(*) from ambassador_notifications) + (select count(*) from commission_ledger)');
  for (const [m, p] of [['GET', '/api/partners/ambassadors'], ['GET', '/api/partners/ambassadors/earnings'], ['GET', '/api/partners/admin/commissions']]) {
    const r = L.curl(['-X', m, `${MAIN}${p}`]);
    L.check(r.status === 401 && r.data && r.data.error === 'signed_out', `${m} ${p} without Authorization answers 401 signed_out`, `${r.status} ${r.text}`);
  }
  // Mutating verbs: with same-origin proof the answer is 401; without any proof the CSRF guard answers 403 forbidden_origin first. Either way nothing runs.
  for (const [m, p] of [['POST', '/api/partners/ambassadors'], ['PATCH', '/api/partners/ambassadors'], ['POST', '/api/partners/ambassadors/earnings'], ['POST', '/api/partners/admin/commissions']]) {
    const same = L.curl(['-X', m, `${MAIN}${p}`, '-H', `Origin: ${MAIN}`, '-H', 'Content-Type: application/json', '-d', '{}']);
    L.check(same.status === 401 && same.data && same.data.error === 'signed_out', `${m} ${p} without Authorization (same-origin) answers 401 signed_out`, `${same.status} ${same.text}`);
    const bare = L.curl(['-X', m, `${MAIN}${p}`, '-H', 'Content-Type: application/json', '-d', '{}']);
    L.check(bare.status === 403 && bare.data && bare.data.error === 'forbidden_origin', `${m} ${p} without Authorization and without any origin proof is stopped by the CSRF guard (403 forbidden_origin)`, `${bare.status} ${bare.text}`);
  }
  L.eq(L.num('select (select count(*) from ambassadors) + (select count(*) from ambassador_notifications) + (select count(*) from commission_ledger)'), writes, 'none of those unauthenticated calls changed the database');
  // From the standalone origin a state-changing call with neither a Bearer token nor same-origin proof is stopped even earlier, by the CSRF guard.
  const noAuthFromSite = L.curl(['-X', 'POST', `${MAIN}/api/partners/ambassadors`, '-H', `Origin: ${AMB}`, '-H', 'Content-Type: application/json', '-d', '{}']);
  L.check(noAuthFromSite.status === 403 && noAuthFromSite.data && noAuthFromSite.data.error === 'forbidden_origin', 'POST without Authorization but with the standalone Origin is refused by the same-origin guard (403 forbidden_origin, nothing executed)', `${noAuthFromSite.status} ${noAuthFromSite.text}`);

  // ── expired, forged and tampered tokens are refused (the identity check is real: the main app verifies them with the IdP) ──
  const now = Math.floor(Date.now() / 1000);
  const base = { aud: 'authenticated', sub: L.PEOPLE.ada.id, email: L.PEOPLE.ada.email, role: 'authenticated', iat: now - 7200 };
  const tokens = {
    expired: signJwt({ ...base, exp: now - 3600 }, L.SECRETS.jwt),
    forged: signJwt({ ...base, exp: now + 3600 }, 'not-the-idp-secret'),
    tampered: (() => { const [h, , s] = payer.access_token.split('.'); return `${h}.${Buffer.from(JSON.stringify({ ...base, sub: L.PEOPLE.admin.id, email: L.PEOPLE.admin.email, exp: now + 3600 })).toString('base64url')}.${s}`; })(),
    garbage: 'not-a-jwt',
  };
  for (const [kind, t] of Object.entries(tokens)) {
    const r = L.curl([`${MAIN}/api/partners/ambassadors`, '-H', `Authorization: Bearer ${t}`]);
    L.check(r.status === 401, `a ${kind} Bearer token is refused with 401`, `${r.status} ${r.text}`);
    const a = L.curl([`${MAIN}/api/partners/admin/commissions`, '-H', `Authorization: Bearer ${t}`]);
    L.check(a.status === 401, `a ${kind} Bearer token cannot reach the admin API either (401)`, `${a.status} ${a.text}`);
  }

  // ── a verified NON-admin is refused on EVERY /api/partners/admin/* route, for reading and for writing ──
  const routes = adminRoutes(L.ROOT);
  L.check(routes.length >= 9, `found ${routes.length} admin route files to test (derived from src/app/api/partners/admin)`, routes.join(', '));
  const bad = [];
  let tried = 0;
  for (const p of routes) {
    // Test exactly the verbs the route implements (read from the source); every other verb must be 405, never executed.
    const file = path.join(L.ROOT, 'src', 'app', p.replace('00000000-0000-4000-8000-000000000000', '[id]'), 'route.ts');
    const implemented = [...fs.readFileSync(file, 'utf8').matchAll(/export (?:async )?function (GET|POST|PATCH|PUT|DELETE)\b/g)].map((m) => m[1]);
    for (const m of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) {
      const r = L.curl(['-X', m, `${MAIN}${p}`, '-H', `Authorization: Bearer ${payer.access_token}`, '-H', 'Content-Type: application/json', '-d', '{}']);
      if (implemented.includes(m)) { tried++; if (r.status !== 403) bad.push(`${m} ${p} -> ${r.status} ${r.text.slice(0, 80)}`); }
      else if (r.status !== 405) bad.push(`${m} ${p} (not implemented) -> ${r.status}, expected 405`);
    }
  }
  L.check(bad.length === 0, `a verified non-admin gets 403 on all ${tried} implemented verb/route pairs of the ${routes.length} admin routes (${routes.map((r) => r.replace('/api/partners/admin/', '')).join(', ')}); other verbs are 405`, bad.join('\n'));
  // the older admin endpoints the standalone also calls
  for (const p of ['/api/admin/commissions', `/api/admin/ambassadors/${L.PEOPLE.ada.id}/program`]) {
    const r = L.curl([`${MAIN}${p}`, '-H', `Authorization: Bearer ${payer.access_token}`]);
    L.check(r.status === 403 || r.status === 401, `non-admin Bearer on ${p} is refused (${r.status})`, `${r.status} ${r.text.slice(0, 120)}`);
  }
  // control: the admin is let in
  const adm = L.curl([`${MAIN}/api/partners/admin/ambassadors`, '-H', `Authorization: Bearer ${admin.access_token}`]);
  L.check(adm.status === 200 && adm.data && adm.data.ok === true, 'control: the confirmed admin gets 200 on /api/partners/admin/ambassadors', `${adm.status} ${adm.text.slice(0, 120)}`);

  // ── the browser: the standalone site never sends credentials; a credentialed cross-origin call is blocked ──
  const w = web.ada;
  if (!w) { L.record('FAIL', 'browser probe needs the applicant context from scenario 1', 'scenario 1 did not leave a browser context'); return; }
  const { page, ctx } = w;
  UI.allowConsole(/probe=[BC]/);   // the browser logs the CORS blocks these probes provoke on purpose
  await ctx.addCookies([{ name: 'sb-localhost-auth-token', value: 'main-app-session-cookie-marker', domain: 'localhost', path: '/' }]);
  await UI.go(page, `${AMB}/status`);
  const bearer = await page.evaluate(async () => { const raw = localStorage.getItem('providia-ambassador-auth'); return raw ? JSON.parse(raw).access_token : null; });
  L.check(Boolean(bearer), 'the standalone site keeps its own session in its own localStorage (not in cookies)');
  const sawCookie = (probe) => w.net.all().filter((r) => r.url.includes(probe) && r.method !== 'OPTIONS').map((r) => Boolean(r.reqHeaders.cookie));

  // A: the site's own client mode (credentials omitted)
  const a = await page.evaluate(async ({ main, bearer }) => { const r = await fetch(`${main}/api/partners/ambassadors?probe=A`, { credentials: 'omit', headers: { Authorization: `Bearer ${bearer}` } }); return { status: r.status, ok: (await r.json()).ok }; }, { main: MAIN, bearer });
  L.check(a.status === 200 && a.ok === true, 'probe A: a credentials:"omit" Bearer call from the standalone origin works (200)', JSON.stringify(a));
  await L.waitFor('probe A in the network log', () => sawCookie('probe=A').length > 0, { timeout: 5000 });
  L.check(sawCookie('probe=A').every((c) => c === false), 'probe A: although the browser jar holds a localhost cookie, the request carried NO Cookie header', JSON.stringify(sawCookie('probe=A')));

  // B: credentials:"include" with the Authorization header (needs a preflight that would have to say Allow-Credentials: true)
  const b = await page.evaluate(async ({ main, bearer }) => { try { await fetch(`${main}/api/partners/ambassadors?probe=B`, { credentials: 'include', headers: { Authorization: `Bearer ${bearer}` } }); return 'resolved'; } catch (e) { return `blocked: ${e.name}`; } }, { main: MAIN, bearer });
  L.check(/^blocked/.test(b), 'probe B: fetch(credentials:"include", Authorization) from the standalone origin is BLOCKED by the browser (no Allow-Credentials)', b);
  const bPre = w.net.preflights('probe=B');
  L.check(bPre.length > 0 && bPre.every((r) => r.resHeaders['access-control-allow-credentials'] === undefined), 'probe B: the server\'s preflight carries no Access-Control-Allow-Credentials', JSON.stringify(bPre.map((r) => r.resHeaders)));
  await L.waitFor('the aborted probe B request to be reported as failed', () => w.net.all().some((r) => r.url.includes('probe=B') && r.method !== 'OPTIONS' && r.failed), { timeout: 5000 }).catch(() => undefined);
  const bReal = w.net.all().filter((r) => r.url.includes('probe=B') && r.method !== 'OPTIONS');
  L.check(bReal.length > 0 && bReal.every((r) => r.status === undefined && r.failed && r.failed.corsErrorStatus && Object.keys(r.reqExtra).length === 0), 'probe B: the real request was aborted before leaving the browser (CORS error, no response, no wire headers, so no cookie)', JSON.stringify(bReal.map((r) => ({ status: r.status, failed: r.failed, wire: Object.keys(r.reqExtra) }))));

  // C: a simple credentialed GET needs no preflight; its response must still be unreadable by the page
  const c = await page.evaluate(async ({ main }) => { try { const r = await fetch(`${main}/api/partners/ambassadors?probe=C`, { credentials: 'include' }); return `readable ${r.status}`; } catch (e) { return `blocked: ${e.name}`; } }, { main: MAIN });
  L.check(/^blocked/.test(c), 'probe C: a credentialed simple GET from the standalone origin cannot be read by the page (no Allow-Credentials)', c);
  await L.waitFor('probe C in the network log', () => sawCookie('probe=C').length > 0, { timeout: 5000 });
  L.record('PASS', `note: probe C request ${sawCookie('probe=C')[0] ? 'DID carry the localhost cookie (cookies are scoped by host, not port, and localhost:3300/:3301 are same-site; on the real cross-site deployment SameSite=Lax withholds it)' : 'carried no cookie'}; either way the response was unreadable and a cookie session cannot do POST (forbidden_origin)`);
  const csrf = L.curl(['-X', 'POST', `${MAIN}/api/partners/ambassadors`, '-H', `Origin: ${AMB}`, '-H', 'Cookie: sb-localhost-auth-token=x', '-H', 'Content-Type: application/json', '-d', '{}']);
  L.check(csrf.status === 403 && csrf.data && csrf.data.error === 'forbidden_origin', 'a cookie-only (no Bearer) POST from the standalone origin is refused: 403 forbidden_origin', `${csrf.status} ${csrf.text}`);
  await ctx.clearCookies({ name: 'sb-localhost-auth-token' });
};
