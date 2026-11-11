/* eslint-disable */
'use strict';
/** Playwright helpers for the stack runner: contexts, hydration-safe navigation, UI sign-in, screenshots, CDP network capture. */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');

const MOBILE = { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const DESKTOP = { viewport: { width: 1280, height: 800 } };

let browser;
const pageErrors = [];
const allowedConsole = [];
/** Console errors a scenario provokes ON PURPOSE (e.g. the browser reporting a CORS block it was asked to attempt). */
const allowConsole = (re) => allowedConsole.push(re);

function playwright() {
  for (const m of [path.join(L.ROOT, 'node_modules', 'playwright-core'), path.join(L.ROOT, 'node_modules', 'playwright')]) {
    try { return require(m); } catch { /* try the next one */ }
  }
  throw new Error('playwright-core is not installed in the main repo');
}

async function launch() {
  const { chromium } = playwright();
  // --no-proxy-server: everything in this stack is on localhost, and nothing may reach out.
  browser = await chromium.launch({ args: ['--no-proxy-server'] });
  return browser;
}
const close = async () => { if (browser) await browser.close().catch(() => undefined); };

/** A fresh isolated browser context (own cookies and localStorage) with one page. kind: 'mobile' | 'desktop'. */
async function open(kind, who) {
  const ctx = await browser.newContext({ ...(kind === 'mobile' ? MOBILE : DESKTOP), locale: 'en-GB', timezoneId: 'UTC', ignoreHTTPSErrors: false });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20_000);
  page.on('pageerror', (e) => pageErrors.push({ who, kind, text: `pageerror: ${e.message}` }));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource/i.test(t)) return; // expected 4xx in the negative tests; asserted separately where it matters
    if (allowedConsole.some((re) => re.test(t))) return;
    pageErrors.push({ who, kind, text: `console.error: ${t}` });
  });
  return { ctx, page, kind, who };
}

/** Navigate and wait until the client has hydrated and settled (inputs are controlled React state; filling earlier would be lost). */
async function go(page, url) {
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

let shotN = 0;
async function shot(page, name) {
  fs.mkdirSync(L.SHOTS, { recursive: true });
  const file = path.join(L.SHOTS, `${String(++shotN).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => undefined);
  return file;
}

/** Sign in through the real /login form of the standalone site and wait for the redirect to `next`. */
async function signIn(page, person, next = '/status') {
  await go(page, `${L.URLS.amb}/login?next=${encodeURIComponent(next)}`);
  await page.locator('#login-email').fill(person.email);
  await page.locator('#login-password').fill(person.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL((u) => u.pathname === next.split('?')[0], { timeout: 20_000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
}

/** Records the browser's REAL network traffic including CORS preflights (they are invisible to page.on('request')). */
async function watchNetwork(ctx, page) {
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  const byId = new Map();
  const list = [];
  const slot = (id) => { if (!byId.has(id)) { const r = { id, extra: {}, reqExtra: {} }; byId.set(id, r); list.push(r); } return byId.get(id); };
  cdp.on('Network.requestWillBeSent', (e) => { const r = slot(e.requestId); Object.assign(r, { url: e.request.url, method: e.request.method, type: e.type, reqHeaders: e.request.headers, initiator: e.initiator && e.initiator.type }); });
  cdp.on('Network.requestWillBeSentExtraInfo', (e) => { slot(e.requestId).reqExtra = e.headers || {}; });
  cdp.on('Network.responseReceived', (e) => { const r = slot(e.requestId); r.status = e.response.status; r.resHeaders = e.response.headers; r.resType = e.type; });
  cdp.on('Network.loadingFailed', (e) => { slot(e.requestId).failed = { errorText: e.errorText, blockedReason: e.blockedReason, corsErrorStatus: e.corsErrorStatus }; });
  cdp.on('Network.responseReceivedExtraInfo', (e) => { const r = slot(e.requestId); r.extra = e.headers || {}; r.extraStatus = e.statusCode; });
  const lower = (h) => Object.fromEntries(Object.entries(h || {}).map(([k, v]) => [k.toLowerCase(), v]));
  return {
    all: () => list.map((r) => ({ ...r, reqHeaders: lower({ ...r.reqHeaders, ...r.reqExtra }), resHeaders: lower({ ...r.resHeaders, ...r.extra }), status: r.status ?? r.extraStatus })),
    preflights: (urlPart) => list.map((r) => ({ ...r, reqHeaders: lower({ ...r.reqHeaders, ...r.reqExtra }), resHeaders: lower({ ...r.resHeaders, ...r.extra }), status: r.status ?? r.extraStatus }))
      .filter((r) => r.method === 'OPTIONS' && r.url.includes(urlPart)),
    detach: () => cdp.detach().catch(() => undefined),
  };
}

const text = async (page, sel = 'main') => (await page.locator(sel).first().innerText().catch(() => '')) || '';

module.exports = { allowConsole, launch, close, open, go, shot, signIn, watchNetwork, text, pageErrors, MOBILE, DESKTOP };
