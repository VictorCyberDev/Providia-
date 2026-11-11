#!/usr/bin/env node
/* eslint-disable */
'use strict';
/**
 * INTEGRATED LOCAL ACCEPTANCE STACK - one command:  node tests/stack/run.cjs
 *
 * REAL: the main Providia app (next build && next start :3300), the standalone Ambassador site (built with NEXT_DIST_DIR=.next-stack,
 *       next start :3301), a PostgreSQL built from every migration (scripts/rehearse-migrations.sh), real Chromium via Playwright.
 * TEST DOUBLES (exactly two): (1) tests/stack/supabase-shim.cjs on :54321, (2) tests/stack/outbound-capture.cjs preloaded into the main
 *       app (Resend / Brevo / Paystack HTTP). See tests/stack/README.md.
 *
 * Env knobs: STACK_SKIP_BUILD=1 reuse the existing builds (fast re-runs), STACK_ONLY=1,2,3 run only those scenarios (later scenarios
 *            that depend on earlier state will fail), STACK_KEEP_UP=1 leave the servers running afterwards (Ctrl-C to stop).
 */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.cjs');
const UI = require('./ui.cjs');

const T0 = Date.now();
const phase = (s) => console.log(`\n[${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s] ${s}`);
const SKIP_BUILD = process.env.STACK_SKIP_BUILD === '1';
const ONLY = (process.env.STACK_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const NEXT = (dir) => path.join(dir, 'node_modules', 'next', 'dist', 'bin', 'next');

const SCENARIOS = [
  ['1', 'Sign in on the standalone origin and apply (real cross-origin preflight)', './scenarios/s1-apply.cjs'],
  ['2', 'CORS and authorisation negatives', './scenarios/s2-cors.cjs'],
  ['3', 'Admin review and approval, with and without a live campaign', './scenarios/s3-approve.cjs'],
  ['4', 'Mail provider failure and recovery', './scenarios/s4-provider.cjs'],
  ['5', 'Ambassador workspace, referral link and k-anonymous dashboard', './scenarios/s5-ambassador.cjs'],
  ['6', 'Commission, refund and payout end to end (real Paystack webhook route)', './scenarios/s6-money.cjs'],
  ['7', 'Notification admin page and provider delivery webhooks', './scenarios/s7-notifications.cjs'],
];

const mainEnv = () => L.cleanEnv({
  NEXT_PUBLIC_SUPABASE_URL: L.URLS.shim,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'stack-publishable',
  SUPABASE_SECRET_KEY: 'stack-secret',
  NEXT_PUBLIC_SITE_URL: L.URLS.main,
  ADMIN_EMAILS: L.PEOPLE.admin.email,
  OWNER_EMAIL: L.OWNER_EMAIL,
  RESEND_API_KEY: 'stack-resend-key',
  CRON_SECRET: L.SECRETS.cron,
  PAYSTACK_SECRET_KEY: L.SECRETS.paystack,
  RESEND_WEBHOOK_SECRET: L.SECRETS.resendWebhook,
  AMBASSADOR_APP_ORIGINS: L.URLS.amb,
  // The emails link the ambassador to the standalone site (that is where the workspace lives).
  AMBASSADOR_WORKSPACE_URL: `${L.URLS.amb}/status`,
});
const ambEnv = () => L.cleanEnv({
  NEXT_PUBLIC_SUPABASE_URL: L.URLS.shim,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'stack-publishable',
  NEXT_PUBLIC_PROVIDIA_URL: L.URLS.main,
  NEXT_DIST_DIR: '.next-stack',
});

async function waitHttp(name, url, rec) {
  await L.waitFor(`${name} to answer ${url}`, async () => {
    if (rec && rec.exited) throw new Error(`${name} exited early (code ${rec.code})`);
    try { const r = await fetch(url, { signal: AbortSignal.timeout(4000) }); return r.status < 500 || r.status === 503; } catch { return false; }
  }, { timeout: 90_000, interval: 300 });
}

/** Next rewrites next-env.d.ts and tsconfig.json of the project it builds. The standalone site is not ours to modify: put them back. */
function guardStandaloneFiles() {
  const files = ['next-env.d.ts', 'tsconfig.json'].map((f) => path.join(L.AMB, f));
  const before = Object.fromEntries(files.map((f) => [f, fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null]));
  return () => {
    for (const f of files) {
      if (before[f] === null || !fs.existsSync(f)) continue;
      const now = fs.readFileSync(f, 'utf8');
      if (now !== before[f] && now.includes('.next-stack')) { fs.writeFileSync(f, before[f]); console.log(`      restored ${path.basename(f)} in the standalone site (the build had rewritten it)`); }
    }
  };
}

async function buildMain() {
  if (SKIP_BUILD && fs.existsSync(path.join(L.ROOT, '.next', 'BUILD_ID'))) return 0;
  return L.runToCompletion('main build', 'node', [NEXT(L.ROOT), 'build'], { cwd: L.ROOT, env: mainEnv(), log: path.join(L.WORK, 'main-build.log') });
}
async function buildStandalone() {
  if (SKIP_BUILD && fs.existsSync(path.join(L.AMB, '.next-stack', 'BUILD_ID'))) return 0;
  const restore = guardStandaloneFiles();
  let code = -1;
  // The other agent edits this tree while we build; a half-saved file can fail the type-check once. Retry a few times.
  for (let attempt = 1; attempt <= 4 && code !== 0; attempt++) {
    code = await L.runToCompletion('standalone build', 'node', [NEXT(L.AMB), 'build'], { cwd: L.AMB, env: ambEnv(), log: path.join(L.WORK, 'amb-build.log') });
    if (code !== 0 && attempt < 4) { console.log(`      standalone build attempt ${attempt} failed; retrying in 20s (the tree may be mid-edit)`); await L.sleep(20_000); }
  }
  restore();
  return code;
}

async function main() {
  fs.rmSync(L.WORK, { recursive: true, force: true });
  fs.mkdirSync(L.WORK, { recursive: true });
  fs.rmSync(L.SHOTS, { recursive: true, force: true });
  fs.mkdirSync(L.SHOTS, { recursive: true });

  console.log('Integrated local acceptance stack');
  console.log('  REAL         : main app :3300, standalone ambassador site :3301, PostgreSQL (all migrations), Chromium (Playwright)');
  console.log('  TEST DOUBLES : (1) Supabase-compatible shim :54321   (2) outbound HTTP capture for Resend / Brevo / Paystack');

  phase('preflight');
  for (const [n, p] of Object.entries(L.PORTS)) if (!(await L.portFree(p))) throw new Error(`port ${p} (${n}) is already in use; stop whatever is listening there`);
  if (!fs.existsSync(path.join(L.AMB, 'package.json'))) throw new Error(`standalone site not found at ${L.AMB}`);
  L.psqlRaw('select 1', { db: 'postgres' });

  phase(`database "${L.DB}": every migration (scripts/rehearse-migrations.sh) + seed`);
  L.psqlRaw(`select pg_terminate_backend(pid) from pg_stat_activity where datname = '${L.DB}' and pid <> pg_backend_pid()`, { db: 'postgres' });
  const reh = await L.runToCompletion('rehearse', 'bash', [path.join(L.ROOT, 'scripts', 'rehearse-migrations.sh')], { cwd: L.ROOT, env: { ...process.env, ...L.PG, REHEARSAL_DB: L.DB }, log: path.join(L.WORK, 'migrations.log') });
  if (reh !== 0) throw new Error(`migration rehearsal failed:\n${L.tail(path.join(L.WORK, 'migrations.log'))}`);
  console.log('      ' + L.tail(path.join(L.WORK, 'migrations.log'), 2).trim().split('\n').pop());
  L.exec(fs.readFileSync(path.join(__dirname, 'seed.sql'), 'utf8'));
  fs.writeFileSync(L.FILES.mailControl, '{}');
  fs.writeFileSync(L.FILES.paystackMap, '{}');

  phase('test double #1: Supabase shim');
  const shimEnv = L.cleanEnv({ ...L.PG, PGDATABASE: L.DB, STACK_SHIM_PORT: String(L.PORTS.shim), STACK_JWT_SECRET: L.SECRETS.jwt });
  const shim = L.startProcess('shim', 'node', [path.join(__dirname, 'supabase-shim.cjs')], { cwd: L.ROOT, env: shimEnv, log: path.join(L.WORK, 'shim.log') });
  await waitHttp('shim', `${L.URLS.shim}/__stack/health`, shim);

  phase(SKIP_BUILD ? 'builds skipped (STACK_SKIP_BUILD=1)' : 'building both apps in parallel (next build)');
  const [mainCode, ambCode] = await Promise.all([buildMain(), buildStandalone()]);
  if (mainCode !== 0) throw new Error(`main app build failed (exit ${mainCode}):\n${L.tail(path.join(L.WORK, 'main-build.log'), 40)}`);
  if (ambCode !== 0) throw new Error(`standalone build failed (exit ${ambCode}):\n${L.tail(path.join(L.WORK, 'amb-build.log'), 40)}`);

  phase('starting the apps (next start)');
  const main = L.startProcess('main', 'node', [NEXT(L.ROOT), 'start', '-p', String(L.PORTS.main)], {
    cwd: L.ROOT, log: path.join(L.WORK, 'main.log'),
    env: { ...mainEnv(), NODE_OPTIONS: `--require ${path.join(__dirname, 'outbound-capture.cjs')}`, STACK_MAIL_LOG: L.FILES.mailLog, STACK_BLOCKED_LOG: L.FILES.blockedLog, STACK_MAIL_CONTROL: L.FILES.mailControl, STACK_PAYSTACK_MAP: L.FILES.paystackMap },
  });
  const amb = L.startProcess('standalone', 'node', [NEXT(L.AMB), 'start', '-p', String(L.PORTS.amb)], { cwd: L.AMB, env: ambEnv(), log: path.join(L.WORK, 'amb.log') });
  await Promise.all([waitHttp('main app', `${L.URLS.main}/api/health`, main), waitHttp('standalone site', `${L.URLS.amb}/`, amb)]);
  console.log(`      main ${L.URLS.main}  standalone ${L.URLS.amb}  shim ${L.URLS.shim}  db ${L.DB}`);

  phase('browser');
  await UI.launch();
  const S = {
    L, UI, cast: {}, tokens: {}, web: {},
    /** Bearer client for a seeded person (signs in through the shim). */
    async as(person) { const s = await L.signIn(person); return { session: s, api: L.apiClient(s.access_token) }; },
  };

  const wanted = SCENARIOS.filter(([id]) => !ONLY.length || ONLY.includes(id));
  for (const [id, title, file] of wanted) {
    phase(`scenario ${id}`);
    await L.guarded(id, title, () => require(file)(S));
  }

  // The whole run must not have reached the outside world, and the browser pages must not have thrown.
  L.scenario('all', 'run-wide guards');
  const blocked = L.blockedLog();
  L.check(blocked.length === 0, 'no outbound request escaped the outbound capture (nothing but Resend/Brevo/Paystack was attempted)', JSON.stringify(blocked.slice(0, 5)));
  L.check(UI.pageErrors.length === 0, 'no uncaught browser errors on any page', UI.pageErrors.slice(0, 6).map((e) => `${e.who}: ${e.text}`).join('\n'));

  if (process.env.STACK_KEEP_UP === '1') { console.log('\nSTACK_KEEP_UP=1: servers left running. Ctrl-C to stop.'); await new Promise(() => undefined); }
}

function report() {
  const s = L.summary();
  console.log('\n' + '='.repeat(78));
  for (const r of L.results) {
    const tag = r.status === 'PASS' ? 'PASS    ' : r.status === 'FAIL' ? 'FAIL    ' : `${r.status.padEnd(8)}`;
    console.log(`${tag}[${r.scenario}] ${r.name}`);
  }
  console.log('='.repeat(78));
  console.log(`SUMMARY: ${s.pass} passed, ${s.fail} failed, ${s.apiOnly} step(s) driven through the real API because the UI page did not exist (marked API-ONLY), ${((Date.now() - T0) / 1000).toFixed(0)}s`);
  console.log('TEST DOUBLES USED: Supabase shim (identity provider + PostgREST subset, runs SQL as postgres, no RLS) and outbound capture (Resend/Brevo/Paystack). Everything else is the real code.');
  return s.fail;
}

let exiting = false;
async function finish(code) {
  if (exiting) return;
  exiting = true;
  await UI.close();
  await L.stopAll();
  process.exit(code);
}
process.on('SIGINT', () => finish(130));
process.on('SIGTERM', () => finish(143));

main().then(async () => { await finish(report() > 0 ? 1 : 0); }).catch(async (e) => {
  console.error('\nSTACK ERROR:', e && e.stack ? e.stack : e);
  for (const [n, f] of [['shim', 'shim.log'], ['main', 'main.log'], ['standalone', 'amb.log']]) { const t = L.tail(path.join(L.WORK, f), 12); if (t.trim()) console.error(`--- ${n} log tail ---\n${t}`); }
  report();
  await finish(2);
});
