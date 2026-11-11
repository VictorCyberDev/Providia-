/* eslint-disable */
'use strict';
/**
 * Shared plumbing for the integrated local acceptance stack runner (tests/stack/run.cjs): configuration, psql, assertions,
 * HTTP helpers, process management, signing helpers. Plain Node, no dependencies.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync, execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const AMB = process.env.STACK_AMBASSADOR_DIR || '/home/user/Providia-ambassardor';
const WORK = path.join(__dirname, '.work');
const SHOTS = path.join(__dirname, 'screenshots');

const PORTS = { shim: 54321, main: 3300, amb: 3301 };
const URLS = { shim: `http://localhost:${PORTS.shim}`, main: `http://localhost:${PORTS.main}`, amb: `http://localhost:${PORTS.amb}` };
const DB = process.env.STACK_DB || 'stack';
const PG = { PGHOST: process.env.PGHOST || '/tmp', PGPORT: process.env.PGPORT || '5544', PGUSER: process.env.PGUSER || 'postgres' };

// Fixed secrets for this throw-away stack. None of them is real.
const SECRETS = {
  cron: crypto.randomBytes(24).toString('hex'),
  paystack: 'sk_test_stack_acceptance_' + crypto.randomBytes(8).toString('hex'),
  resendWebhook: 'whsec_' + crypto.randomBytes(24).toString('base64'),
  jwt: 'stack-jwt-secret-for-local-acceptance-only-0123456789',
};
const PEOPLE = {
  admin: { email: 'admin@stack.test', password: 'Stack-pass-1!', id: '00000000-0000-4000-8000-0000000000a1', name: 'Stack Admin' },
  ada: { email: 'ada@stack.test', password: 'Stack-pass-1!', id: '00000000-0000-4000-8000-0000000000b1', name: 'Ada Stackwell' },
  bola: { email: 'bola@stack.test', password: 'Stack-pass-1!', id: '00000000-0000-4000-8000-0000000000b2', name: 'Bola Nocampus' },
  chidi: { email: 'chidi@stack.test', password: 'Stack-pass-1!', id: '00000000-0000-4000-8000-0000000000b3', name: 'Chidi Retryman' },
  payer: { email: 'payer@stack.test', password: 'Stack-pass-1!', id: '00000000-0000-4000-8000-0000000000c1', name: 'Pat Payer' },
};
const OWNER_EMAIL = 'owner@stack.test';
const CAMPAIGN = 'ambassador-evergreen';

const FILES = {
  mailLog: path.join(WORK, 'mail.jsonl'),
  blockedLog: path.join(WORK, 'blocked.jsonl'),
  mailControl: path.join(WORK, 'mail-control.json'),
  paystackMap: path.join(WORK, 'paystack-map.json'),
};

// ───────────────────────── reporting ─────────────────────────
const results = [];
let currentScenario = '';
const colour = (c, s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);

function scenario(id, title) {
  currentScenario = id;
  console.log(`\n${colour(1, `== Scenario ${id}: ${title}`)}`);
}
function record(status, name, detail) {
  results.push({ scenario: currentScenario, status, name, detail });
  const tag = status === 'PASS' ? colour(32, 'PASS') : status === 'FAIL' ? colour(31, 'FAIL') : colour(33, status);
  console.log(`  ${tag}  [${currentScenario}] ${name}${detail && status !== 'PASS' ? `\n        -> ${String(detail).split('\n').join('\n           ')}` : ''}`);
}
/** Asserts a condition. Never throws: a failed assertion is reported and the run continues, the exit code reflects it. */
function check(cond, name, detail) {
  record(cond ? 'PASS' : 'FAIL', name, cond ? undefined : detail);
  return Boolean(cond);
}
function eq(actual, expected, name) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  return check(ok, name, `expected ${JSON.stringify(expected)} but got ${JSON.stringify(actual)}`);
}
/** A step that could not be driven through the real UI and used the real API instead (the page did not exist yet). */
function apiOnly(name, why) { record('API-ONLY', name, why); }
function summary() {
  const count = (s) => results.filter((r) => r.status === s).length;
  return { pass: count('PASS'), fail: count('FAIL'), apiOnly: count('API-ONLY'), total: results.length };
}

/** Run one scenario; an exception in it is a FAIL line, and later scenarios still run. */
async function guarded(id, title, fn) {
  scenario(id, title);
  try { await fn(); } catch (e) { record('FAIL', `scenario ${id} aborted by an unexpected error`, e && e.stack ? e.stack : String(e)); }
}

// ───────────────────────── waiting without sleeping blindly ─────────────────────────
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Polls `fn` until it returns a truthy value (returned) or the deadline passes (throws, naming what we waited for). */
async function waitFor(what, fn, { timeout = 30_000, interval = 150 } = {}) {
  const end = Date.now() + timeout;
  let last;
  for (;;) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    if (Date.now() > end) throw new Error(`timed out after ${timeout}ms waiting for: ${what}${last instanceof Error ? ` (last error: ${last.message})` : ''}`);
    await sleep(interval);
  }
}

// ───────────────────────── database ─────────────────────────
function psqlRaw(sql, { db = DB, input = true } = {}) {
  const r = spawnSync('psql', ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-h', PG.PGHOST, '-p', PG.PGPORT, '-U', PG.PGUSER, '-d', db], { input: sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`psql failed: ${(r.stderr || '').trim().split('\n')[0]}\n  SQL: ${sql.slice(0, 300)}`);
  return r.stdout.replace(/\n+$/, '');
}
/** Single value as text ('' when null). */
const val = (sql) => psqlRaw(sql);
const num = (sql) => Number(psqlRaw(sql));
/** Rows as an array of objects. */
const rows = (sql) => JSON.parse(psqlRaw(`select coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) from (${sql.replace(/;\s*$/, '')}) q`));
const row = (sql) => rows(sql)[0] || null;
const exec = (sql) => { psqlRaw(sql); };
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

// ───────────────────────── mail log (outbound capture) ─────────────────────────
function mailLog() {
  try { return fs.readFileSync(FILES.mailLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
/** Accepted (ok) mails matching a predicate. */
const mails = (pred = () => true) => mailLog().filter((m) => m.ok && pred(m));
const mailAttempts = (pred = () => true) => mailLog().filter((m) => pred(m));
const blockedLog = () => { try { return fs.readFileSync(FILES.blockedLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const setMailControl = (obj) => fs.writeFileSync(FILES.mailControl, JSON.stringify(obj));
const setPaystack = (map) => fs.writeFileSync(FILES.paystackMap, JSON.stringify(map));
const stripHtml = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

/** Polls for `ms` and reports whether `fn()` stayed equal to its first value the whole time (the honest way to assert that nothing happened). */
async function staysEqual(fn, ms = 1500, interval = 200) {
  const first = JSON.stringify(await fn());
  const end = Date.now() + ms;
  while (Date.now() < end) { await sleep(interval); if (JSON.stringify(await fn()) !== first) return false; }
  return true;
}

/** A valid application body for POST /api/partners/ambassadors. */
const applicationBody = (name, email, institution) => ({
  name, email, institution, country: 'Nigeria', role: 'Student leader', program: 'Computer Science',
  profileUrl: '', primaryChannel: 'WhatsApp groups', audienceSize: '300 students in a group chat', heardAbout: 'A friend',
  experience: 'I run the careers club at my campus and host a weekly session for first-years.',
  motivation: 'I want my peers to find credible opportunities and avoid scams.',
  first30Days: 'Two sessions in the club, one broadcast to my groups, and a short walkthrough for friends.',
});

// ───────────────────────── http ─────────────────────────
async function http(url, { method = 'GET', headers = {}, body, json, timeout = 30_000 } = {}) {
  const h = { ...headers };
  let b = body;
  if (json !== undefined) { b = JSON.stringify(json); h['Content-Type'] = h['Content-Type'] || 'application/json'; }
  const res = await fetch(url, { method, headers: h, body: b, redirect: 'manual', signal: AbortSignal.timeout(timeout) });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), text, data, res };
}

/** curl, because the cross-origin negatives are about what a plain HTTP client sees. */
function curl(args) {
  const r = spawnSync('curl', ['-s', '-i', '--noproxy', '*', '--max-time', '30', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`curl failed (${r.status}): ${r.stderr}`);
  const [head, ...rest] = r.stdout.split(/\r?\n\r?\n/);
  const lines = head.split(/\r?\n/);
  const status = Number((/^HTTP\/[\d.]+ (\d+)/.exec(lines[0]) || [])[1]);
  const headers = {};
  for (const l of lines.slice(1)) { const i = l.indexOf(':'); if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  const text = rest.join('\n\n');
  let data = null; try { data = JSON.parse(text); } catch { /* not json */ }
  return { status, headers, text, data };
}

/** Password sign-in against the shim; returns the session. */
async function signIn(person) {
  const r = await http(`${URLS.shim}/auth/v1/token?grant_type=password`, { method: 'POST', json: { email: person.email, password: person.password } });
  if (r.status !== 200) throw new Error(`shim sign-in failed for ${person.email}: ${r.status} ${r.text}`);
  return r.data;
}

/** Bearer-token client for the main app's API (what the standalone site's own client does, minus the browser). */
function apiClient(token) {
  const call = (method, p, body, extra = {}) => http(`${URLS.main}${p}`, { method, headers: { Authorization: `Bearer ${token}`, ...extra }, json: body });
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), patch: (p, b) => call('PATCH', p, b ?? {}), raw: call };
}

// ───────────────────────── signing ─────────────────────────
const paystackSign = (raw) => crypto.createHmac('sha512', SECRETS.paystack).update(raw).digest('hex');
function svixHeaders(raw, { id = `msg_${crypto.randomBytes(6).toString('hex')}`, ts = Math.floor(Date.now() / 1000), secret = SECRETS.resendWebhook } = {}) {
  const key = Buffer.from(secret.startsWith('whsec_') ? secret.slice(6) : secret, 'base64');
  const sig = crypto.createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest('base64');
  return { 'svix-id': id, 'svix-timestamp': String(ts), 'svix-signature': `v1,${sig}`, 'Content-Type': 'application/json' };
}

// ───────────────────────── processes ─────────────────────────
const children = [];
function cleanEnv(extra = {}) {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(https?_proxy|all_proxy)$/i.test(k)) delete env[k];
  env.NO_PROXY = env.no_proxy = 'localhost,127.0.0.1,::1';
  env.NEXT_TELEMETRY_DISABLED = '1';
  delete env.NODE_OPTIONS;
  return { ...env, ...extra };
}
function startProcess(name, cmd, args, { cwd, env, log }) {
  const out = fs.openSync(log, 'w');
  const p = spawn(cmd, args, { cwd, env, stdio: ['ignore', out, out], detached: true });
  const rec = { name, p, exited: false, code: null };
  p.on('exit', (c) => { rec.exited = true; rec.code = c; });
  children.push(rec);
  return rec;
}
function runToCompletion(name, cmd, args, { cwd, env, log }) {
  const out = fs.openSync(log, 'w');
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, env, stdio: ['ignore', out, out] });
    p.on('exit', (code) => resolve(code));
    p.on('error', () => resolve(-1));
  });
}
async function stopAll() {
  for (const c of children.slice().reverse()) {
    if (c.exited) continue;
    try { process.kill(-c.p.pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  const end = Date.now() + 8000;
  while (children.some((c) => !c.exited) && Date.now() < end) await sleep(100);
  for (const c of children) if (!c.exited) { try { process.kill(-c.p.pid, 'SIGKILL'); } catch { /* gone */ } }
}
async function portFree(port) {
  return new Promise((resolve) => {
    const s = require('node:net').createServer();
    s.once('error', () => resolve(false));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(true)));
  });
}
const tail = (file, n = 25) => { try { return fs.readFileSync(file, 'utf8').split('\n').slice(-n).join('\n'); } catch { return '(no log)'; } };

module.exports = {
  ROOT, AMB, WORK, SHOTS, PORTS, URLS, DB, PG, SECRETS, PEOPLE, OWNER_EMAIL, CAMPAIGN, FILES,
  scenario, record, check, eq, apiOnly, summary, guarded, results,
  sleep, waitFor, staysEqual, applicationBody, psqlRaw, val, num, rows, row, exec, q,
  mailLog, mails, mailAttempts, blockedLog, setMailControl, setPaystack, stripHtml,
  http, curl, signIn, apiClient, paystackSign, svixHeaders,
  cleanEnv, startProcess, runToCompletion, stopAll, portFree, tail, execFileSync,
};
