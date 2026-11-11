#!/usr/bin/env node
/* eslint-disable */
/**
 * TEST DOUBLE #1 of 2 - a Supabase-compatible HTTP shim for the integrated local acceptance stack.
 *
 * What it stands in for: the hosted Supabase project (GoTrue auth + PostgREST). Nothing else in the stack is simulated: the
 * database behind it is a REAL PostgreSQL built from every migration, and the apps talk to it with the REAL @supabase/supabase-js.
 *
 * What it is: a small plain-Node HTTP server (no dependencies) that reads users from the real database (auth.users) through the
 * `psql` CLI and runs every REST/RPC call as the postgres superuser, which stands in for the Supabase *service role*.
 *
 * What it deliberately does NOT do (so do not read a pass here as proof of these - tests/sql/*.sql cover them):
 *   - It does not enforce row-level security or per-role grants: every REST/RPC call runs as postgres.
 *   - It is a TEST identity provider: passwords live in auth.users.encrypted_password as PLAIN TEXT, the email one-time code is the
 *     fixed value 424242, and CORS is permissive. Never expose it.
 *   - PostgREST coverage is a subset (see README): filters eq/neq/in/is/lt/lte/gt/gte/like/ilike/not/or, select=cols, order, limit,
 *     offset, single-object Accept, Prefer return/count/resolution, upsert with on_conflict. Anything else answers 400 PGRST100
 *     ("shim does not support ...") so an unsupported call fails loudly instead of silently returning wrong data.
 *
 * Env: PGHOST PGPORT PGUSER PGDATABASE (the real DB), STACK_SHIM_PORT (54321), STACK_JWT_SECRET, STACK_JWT_TTL (seconds, 3600),
 *      STACK_OTP_CODE (424242).
 */
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const PORT = Number(process.env.STACK_SHIM_PORT || 54321);
const JWT_SECRET = process.env.STACK_JWT_SECRET || 'stack-jwt-secret-for-local-acceptance-only-0123456789';
const JWT_TTL = Number(process.env.STACK_JWT_TTL || 3600);
const OTP_CODE = process.env.STACK_OTP_CODE || '424242';
const ISS = `http://localhost:${PORT}/auth/v1`;

// ───────────────────────── JWT (HS256) ─────────────────────────
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const hmac = (data, secret) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

function signJwt(claims, secret = JWT_SECRET) {
  const head = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64u(JSON.stringify(claims));
  return `${head}.${body}.${hmac(`${head}.${body}`, secret)}`;
}

/** Returns { ok:true, claims } or { ok:false, reason }. Verifies signature (constant time), alg, exp and aud. */
function verifyJwt(token, secret = JWT_SECRET, now = Math.floor(Date.now() / 1000)) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return { ok: false, reason: 'token is malformed: token contains an invalid number of segments' };
  let head, claims;
  try {
    head = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'token is malformed: could not decode' };
  }
  if (head.alg !== 'HS256') return { ok: false, reason: 'token signature is invalid: unsupported algorithm' };
  const want = Buffer.from(hmac(`${parts[0]}.${parts[1]}`, secret));
  const got = Buffer.from(parts[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return { ok: false, reason: 'token signature is invalid: signature is invalid' };
  if (typeof claims.exp !== 'number' || claims.exp <= now) return { ok: false, reason: 'token has invalid claims: token is expired' };
  if (claims.aud !== 'authenticated') return { ok: false, reason: 'token has invalid claims: invalid audience' };
  if (!claims.sub) return { ok: false, reason: 'token has invalid claims: missing sub' };
  return { ok: true, claims };
}

// ───────────────────────── psql ─────────────────────────
function psql(sql) {
  return new Promise((resolve, reject) => {
    const args = ['-X', '-q', '-t', '-A', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-v', 'SHOW_CONTEXT=never',
      '-h', process.env.PGHOST || '/tmp', '-p', process.env.PGPORT || '5544', '-U', process.env.PGUSER || 'postgres', '-d', process.env.PGDATABASE || 'stack'];
    const p = spawn('psql', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out.replace(/\n+$/, '')) : reject(parsePgError(err))));
    p.stdin.end(`set standard_conforming_strings = on;\n${sql}\n`);
  });
}

class PgError extends Error {}
function parsePgError(stderr) {
  const e = new PgError('database error');
  const m = /ERROR:\s+([0-9A-Z]{5}):\s+([\s\S]*?)(?:\n(?:DETAIL|HINT|LOCATION|QUERY|CONTEXT):|\s*$)/.exec(stderr);
  e.sqlstate = m ? m[1] : 'XX000';
  // psql appends "LINE n: ..." and a caret line to some messages; PostgREST does not, so drop them.
  e.message = (m ? m[2].trim() : stderr.trim().slice(0, 300)).replace(/\nLINE \d+:[\s\S]*$/, '').trim();
  e.details = ((/\nDETAIL:\s+([\s\S]*?)(?:\n(?:HINT|LOCATION|QUERY|CONTEXT):|\s*$)/.exec(stderr) || [])[1] || '').replace(/\nSCHEMA NAME:[\s\S]*$/, '').trim() || null;
  e.hint = (/\nHINT:\s+([\s\S]*?)(?:\n(?:LOCATION|QUERY|CONTEXT):|\s*$)/.exec(stderr) || [])[1] || null;
  return e;
}

const lit = (v) => {
  const s = String(v);
  if (s.includes('\0')) throw badRequest('PGRST100', 'NUL byte in value');
  return `'${s.replace(/'/g, "''")}'`;
};
const IDENT = /^[a-z_][a-z0-9_]*$/;
const ident = (s) => {
  if (!IDENT.test(String(s))) throw badRequest('PGRST100', `invalid identifier "${String(s).slice(0, 40)}"`);
  return `"${s}"`;
};

class HttpError extends Error {
  constructor(status, body) { super(body.message); this.status = status; this.body = body; }
}
const badRequest = (code, message, details = null, hint = null) => new HttpError(400, { code, message, details, hint });
const unsupported = (what) => badRequest('PGRST100', `shim does not support ${what}`, null, 'This is a test double; extend tests/stack/supabase-shim.cjs if a new call is genuinely needed.');

function httpFromPg(e) {
  const s = e.sqlstate || 'XX000';
  let status = 400;
  if (s === '23505' || s === '23503' || s === '40001' || s === '40P01') status = 409;
  else if (s === '42501') status = 403;
  else if (s === '42P01' || s === '42883') status = 404;
  else if (s === 'XX000' || s.startsWith('08') || s.startsWith('53') || s.startsWith('57')) status = 500;
  return new HttpError(status, { code: s, message: e.message, details: e.details, hint: e.hint });
}

// ───────────────────────── users / auth ─────────────────────────
async function userBy(where) {
  const out = await psql(`select to_jsonb(u) from auth.users u where ${where} limit 1`);
  return out ? JSON.parse(out) : null;
}
const userByEmail = (email) => userBy(`lower(email) = lower(${lit(email)})`);
const userById = (id) => (/^[0-9a-f-]{36}$/i.test(String(id)) ? userBy(`id = ${lit(id)}`) : null);

function userJson(u) {
  const confirmed = u.email_confirmed_at || null;
  return {
    id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: confirmed, phone: u.phone || '',
    confirmed_at: confirmed, last_sign_in_at: u.last_sign_in_at || null,
    app_metadata: Object.assign({ provider: 'email', providers: ['email'] }, u.raw_app_meta_data || {}),
    user_metadata: u.raw_user_meta_data || {}, identities: [], created_at: u.created_at, updated_at: u.created_at, is_anonymous: false,
  };
}

function refreshToken(sub) {
  const body = b64u(JSON.stringify({ sub, exp: Math.floor(Date.now() / 1000) + 30 * 86400, jti: crypto.randomBytes(8).toString('hex') }));
  return `rt.${body}.${hmac(`rt.${body}`, JWT_SECRET)}`;
}
function readRefreshToken(t) {
  const m = /^rt\.([^.]+)\.([^.]+)$/.exec(String(t || ''));
  if (!m) return null;
  const want = Buffer.from(hmac(`rt.${m[1]}`, JWT_SECRET));
  const got = Buffer.from(m[2]);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try { const c = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); return c.exp > Date.now() / 1000 ? c : null; } catch { return null; }
}

function sessionFor(u) {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + JWT_TTL;
  const access = signJwt({
    aud: 'authenticated', exp, iat: now, iss: ISS, sub: u.id, email: u.email, phone: u.phone || '',
    app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: u.raw_user_meta_data || {}, role: 'authenticated', aal: 'aal1',
    amr: [{ method: 'password', timestamp: now }], session_id: crypto.randomUUID(), is_anonymous: false,
  });
  return { access_token: access, token_type: 'bearer', expires_in: JWT_TTL, expires_at: exp, refresh_token: refreshToken(u.id), user: userJson(u) };
}

const authErr = (status, error_code, msg) => new HttpError(status, { code: status, error_code, msg });

function mayLogIn(u) {
  if (!u || u.deleted_at) return authErr(400, 'invalid_credentials', 'Invalid login credentials');
  if (u.banned_until && Date.parse(u.banned_until) > Date.now()) return authErr(400, 'user_banned', 'User is banned');
  if (!u.email_confirmed_at) return authErr(400, 'email_not_confirmed', 'Email not confirmed');
  return null;
}

async function handleAuth(req, res, url, body) {
  const p = url.pathname.replace(/\/+$/, '');
  const method = req.method;
  if (p === '/auth/v1/token' && method === 'POST') {
    const grant = url.searchParams.get('grant_type');
    if (grant === 'password') {
      const u = await userByEmail(body.email || '');
      const wrong = !u || !u.encrypted_password || u.encrypted_password !== String(body.password ?? '');
      if (wrong) throw authErr(400, 'invalid_credentials', 'Invalid login credentials');
      const bad = mayLogIn(u);
      if (bad) throw bad;
      await psql(`update auth.users set last_sign_in_at = now() where id = ${lit(u.id)}`);
      return send(res, 200, sessionFor(u));
    }
    if (grant === 'refresh_token') {
      const c = readRefreshToken(body.refresh_token);
      if (!c) throw authErr(400, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
      const u = await userById(c.sub);
      const bad = mayLogIn(u);
      if (bad) throw bad;
      return send(res, 200, sessionFor(u));
    }
    throw authErr(400, 'unsupported_grant_type', `unsupported grant_type ${grant}`);
  }
  if (p === '/auth/v1/otp' && method === 'POST') {
    const u = await userByEmail(body.email || '');
    if (!u && body.create_user === false) throw authErr(422, 'otp_disabled', 'Signups not allowed for otp');
    if (!u) throw authErr(422, 'signup_disabled', 'Signups not allowed for this instance');
    return send(res, 200, {});
  }
  if (p === '/auth/v1/verify' && method === 'POST') {
    const u = await userByEmail(body.email || '');
    if (!u || String(body.token || '') !== OTP_CODE) throw authErr(403, 'otp_expired', 'Token has expired or is invalid');
    const bad = mayLogIn(u);
    if (bad) throw bad;
    await psql(`update auth.users set last_sign_in_at = now() where id = ${lit(u.id)}`);
    return send(res, 200, sessionFor(u));
  }
  if (p === '/auth/v1/user' && method === 'GET') {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
    if (!m) throw authErr(401, 'no_authorization', 'This endpoint requires a Bearer token');
    const v = verifyJwt(m[1]);
    if (!v.ok) throw authErr(401, 'bad_jwt', `invalid JWT: unable to parse or verify signature, ${v.reason}`);
    const u = await userById(v.claims.sub);
    if (!u || u.deleted_at) throw authErr(403, 'user_not_found', 'User from sub claim in JWT does not exist');
    return send(res, 200, userJson(u));
  }
  if (p === '/auth/v1/logout' && method === 'POST') {
    res.writeHead(204, corsHeaders(req));
    return res.end();
  }
  if (p === '/auth/v1/settings' && method === 'GET') {
    return send(res, 200, { external: { email: true }, disable_signup: true, mailer_autoconfirm: false, phone_autoconfirm: false });
  }
  throw new HttpError(404, { code: 404, error_code: 'not_found', msg: `shim: no auth route ${method} ${p}` });
}

// ───────────────────────── PostgREST subset ─────────────────────────
const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'and', 'or', 'not', 'apikey']);

function splitTop(s, sep = ',') {
  const out = []; let depth = 0, cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') q = !q;
    if (!q) { if (c === '(') depth++; if (c === ')') depth--; }
    if (c === sep && depth === 0 && !q) { out.push(cur); cur = ''; } else cur += c;
  }
  if (cur !== '') out.push(cur);
  return out;
}
const unq = (s) => (s.length >= 2 && s[0] === '"' && s[s.length - 1] === '"' ? s.slice(1, -1).replace(/\\(.)/g, '$1') : s);

function cond(col, expr) {
  let op, val, neg = false;
  let rest = expr;
  if (rest.startsWith('not.')) { neg = true; rest = rest.slice(4); }
  const dot = rest.indexOf('.');
  if (dot < 0) throw badRequest('PGRST100', `failed to parse filter (${expr})`);
  op = rest.slice(0, dot); val = rest.slice(dot + 1);
  const c = ident(col);
  let sql;
  switch (op) {
    case 'eq': sql = `${c} = ${lit(unq(val))}`; break;
    case 'neq': sql = `${c} <> ${lit(unq(val))}`; break;
    case 'gt': sql = `${c} > ${lit(unq(val))}`; break;
    case 'gte': sql = `${c} >= ${lit(unq(val))}`; break;
    case 'lt': sql = `${c} < ${lit(unq(val))}`; break;
    case 'lte': sql = `${c} <= ${lit(unq(val))}`; break;
    case 'like': sql = `${c} like ${lit(unq(val).replace(/\*/g, '%'))}`; break;
    case 'ilike': sql = `${c} ilike ${lit(unq(val).replace(/\*/g, '%'))}`; break;
    case 'is': {
      const v = val.toLowerCase();
      if (!['null', 'true', 'false', 'unknown'].includes(v)) throw badRequest('PGRST100', `invalid is. value ${val}`);
      sql = `${c} is ${v}`; break;
    }
    case 'in': {
      if (!val.startsWith('(') || !val.endsWith(')')) throw badRequest('PGRST100', 'in. needs a (list)');
      const items = splitTop(val.slice(1, -1)).map((x) => lit(unq(x)));
      sql = items.length ? `${c} in (${items.join(',')})` : 'false'; break;
    }
    case 'cs': sql = `${c} @> ${lit(unq(val))}`; break;
    case 'cd': sql = `${c} <@ ${lit(unq(val))}`; break;
    default: throw unsupported(`filter operator "${op}"`);
  }
  return neg ? `not (${sql})` : sql;
}

function logicTree(expr, joiner) {
  // expr like "(a.eq.1,b.gt.2,and(c.eq.1,d.eq.2))"
  const inner = expr.trim();
  if (!inner.startsWith('(') || !inner.endsWith(')')) throw badRequest('PGRST100', `failed to parse logic tree (${expr})`);
  const parts = splitTop(inner.slice(1, -1)).map((p) => {
    const m = /^(and|or)(\(.*\))$/.exec(p);
    if (m) return logicTree(m[2], m[1]);
    const dot = p.indexOf('.');
    return cond(p.slice(0, dot), p.slice(dot + 1));
  });
  return `(${parts.join(` ${joiner} `)})`;
}

function whereFromQuery(url, alias) {
  const clauses = [];
  for (const [k, v] of url.searchParams.entries()) {
    if (k === 'or' || k === 'and') { clauses.push(logicTree(v, k)); continue; }
    if (RESERVED.has(k)) continue;
    clauses.push(cond(k, v));
  }
  let sql = clauses.join(' and ');
  if (alias) sql = sql.replace(/(^|[ (])"([a-z_][a-z0-9_]*)"/g, (_m, pre, col) => `${pre}${alias}."${col}"`);
  return sql ? ` where ${sql}` : '';
}

function selectList(url) {
  const s = url.searchParams.get('select');
  if (!s || s === '*') return '*';
  const cols = splitTop(s).map((c) => {
    c = c.trim();
    if (c === '*') return '*';
    if (/[()!:>]/.test(c)) throw unsupported(`select item "${c}" (embedding, casts and aliases)`);
    return ident(c);
  });
  return cols.join(', ');
}

function orderBy(url) {
  const o = url.searchParams.get('order');
  if (!o) return '';
  return ' order by ' + splitTop(o).map((part) => {
    const [col, ...mods] = part.split('.');
    let s = ident(col);
    for (const m of mods) {
      if (m === 'asc' || m === 'desc') s += ` ${m}`;
      else if (m === 'nullsfirst') s += ' nulls first';
      else if (m === 'nullslast') s += ' nulls last';
      else throw badRequest('PGRST100', `bad order modifier ${m}`);
    }
    return s;
  }).join(', ');
}

function intParam(url, name) {
  const v = url.searchParams.get(name);
  if (v === null) return null;
  if (!/^\d{1,9}$/.test(v)) throw badRequest('PGRST100', `bad ${name}`);
  return Number(v);
}

function parsePrefer(req) {
  const p = {};
  for (const part of String(req.headers.prefer || '').split(',')) {
    const [k, v] = part.trim().split('=');
    if (k) p[k.trim()] = (v || '').trim();
  }
  return p;
}

const wantsObject = (req) => /application\/vnd\.pgrst\.object\+json/.test(req.headers.accept || '');

function rowsToResponse(req, res, rows, { status = 200, total = null, offset = 0, head = false } = {}) {
  const headers = {};
  if (total !== null) headers['Content-Range'] = rows.length ? `${offset}-${offset + rows.length - 1}/${total}` : `*/${total}`;
  if (wantsObject(req)) {
    if (rows.length !== 1) {
      throw new HttpError(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows`, hint: null });
    }
    return head ? send(res, status, undefined, headers, req) : send(res, status, rows[0], headers, req);
  }
  return head ? send(res, status, undefined, headers, req) : send(res, status, rows, headers, req);
}

async function table(req, res, url, name, body) {
  const t = `public.${ident(name)}`;
  const prefer = parsePrefer(req);
  const profile = req.headers['accept-profile'] || req.headers['content-profile'];
  if (profile && profile !== 'public') throw new HttpError(406, { code: 'PGRST106', message: `The schema must be one of the following: public`, details: null, hint: null });
  const m = req.method;

  if (m === 'GET' || m === 'HEAD') {
    const where = whereFromQuery(url);
    const limit = intParam(url, 'limit'), offset = intParam(url, 'offset') || 0;
    let total = null;
    if (prefer.count) total = Number(await psql(`select count(*) from ${t}${where}`));
    if (m === 'HEAD') return rowsToResponse(req, res, [], { total: total ?? 0, head: true });
    const sql = `select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from (select ${selectList(url)} from ${t}${where}${orderBy(url)}${limit !== null ? ` limit ${limit}` : ''}${offset ? ` offset ${offset}` : ''}) r`;
    const rows = JSON.parse(await psql(sql));
    return rowsToResponse(req, res, rows, { total, offset });
  }

  const returning = prefer.return === 'representation';
  const outCols = selectList(url);
  /** RETURNING list qualified with the target alias `t` (the UPDATE ... FROM source also has every column name). */
  const retCols = outCols === '*' ? 't.*' : outCols.split(', ').map((c) => (c === '*' ? 't.*' : `t.${c}`)).join(', ');

  if (m === 'POST') {
    const list = Array.isArray(body) ? body : [body];
    if (!list.length || list.some((r) => !r || typeof r !== 'object' || Array.isArray(r))) throw badRequest('PGRST102', 'All object keys must match');
    const onConflict = url.searchParams.get('on_conflict');
    const resolution = prefer.resolution; // merge-duplicates | ignore-duplicates
    const stmts = [];
    for (const row of list) {
      const keys = Object.keys(row);
      const rec = `jsonb_populate_record(null::${t}, ${lit(JSON.stringify(row))}::jsonb) as __r`;
      let sql;
      if (!keys.length) sql = `insert into ${t} default values`;
      else {
        const cols = keys.map(ident).join(', ');
        sql = `insert into ${t} as t (${cols}) select ${keys.map((k) => `__r.${ident(k)}`).join(', ')} from ${rec}`;
      }
      if (resolution === 'ignore-duplicates' || resolution === 'merge-duplicates') {
        let target;
        if (onConflict) target = splitTop(onConflict).map((c) => ident(c.trim())).join(', ');
        else target = (await pkColumns(name)).map(ident).join(', ');
        if (!target) throw badRequest('PGRST100', 'upsert needs on_conflict or a primary key');
        if (resolution === 'ignore-duplicates') sql += ` on conflict (${target}) do nothing`;
        else {
          const conflictSet = new Set(target.replace(/"/g, '').split(',').map((s) => s.trim()));
          const upd = keys.filter((k) => !conflictSet.has(k)).map((k) => `${ident(k)} = excluded.${ident(k)}`);
          sql += upd.length ? ` on conflict (${target}) do update set ${upd.join(', ')}` : ` on conflict (${target}) do nothing`;
        }
      }
      stmts.push(returning ? `with w as (${sql} returning ${retCols}) select to_jsonb(w) from w;` : `${sql};`);
    }
    const out = await psql(`begin;\n${stmts.join('\n')}\ncommit;`);
    if (!returning) return send(res, 201, undefined, {}, req);
    const rows = out ? out.split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    return rowsToResponse(req, res, rows, { status: 201 });
  }

  if (m === 'PATCH') {
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw badRequest('PGRST102', 'Empty or invalid json');
    const keys = Object.keys(body);
    if (!keys.length) return send(res, returning ? 200 : 204, returning ? [] : undefined, {}, req);
    const where = whereFromQuery(url, 't');
    const sets = keys.map((k) => `${ident(k)} = __r.${ident(k)}`).join(', ');
    const sql = `update ${t} as t set ${sets} from jsonb_populate_record(null::${t}, ${lit(JSON.stringify(body))}::jsonb) as __r${where}`;
    if (!returning) { await psql(`${sql};`); return send(res, 204, undefined, {}, req); }
    const out = await psql(`with w as (${sql} returning ${retCols}) select coalesce(jsonb_agg(to_jsonb(w)), '[]'::jsonb) from w;`);
    return rowsToResponse(req, res, JSON.parse(out));
  }

  if (m === 'DELETE') {
    const where = whereFromQuery(url, 't');
    const sql = `delete from ${t} as t${where}`;
    if (!returning) { await psql(`${sql};`); return send(res, 204, undefined, {}, req); }
    const out = await psql(`with w as (${sql} returning ${retCols}) select coalesce(jsonb_agg(to_jsonb(w)), '[]'::jsonb) from w;`);
    return rowsToResponse(req, res, JSON.parse(out));
  }
  throw new HttpError(405, { code: 'PGRST117', message: `Unsupported HTTP method: ${m}`, details: null, hint: null });
}

const pkCache = new Map();
async function pkColumns(name) {
  if (pkCache.has(name)) return pkCache.get(name);
  const out = await psql(`select coalesce(jsonb_agg(a.attname order by array_position(i.indkey::int2[], a.attnum)), '[]'::jsonb) from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey) where i.indrelid = ${lit('public.' + name)}::regclass and i.indisprimary`);
  const cols = JSON.parse(out);
  pkCache.set(name, cols);
  return cols;
}

const fnCache = new Map();
async function functionDefs(name) {
  if (fnCache.has(name)) return fnCache.get(name);
  const out = await psql(`select coalesce(jsonb_agg(jsonb_build_object(
      'names', coalesce(to_jsonb(p.proargnames), '[]'::jsonb), 'nin', p.pronargs, 'ndef', p.pronargdefaults, 'retset', p.proretset, 'ret', format_type(p.prorettype, null),
      'types', (select coalesce(jsonb_agg(format_type(u.t, null) order by u.o), '[]'::jsonb) from unnest(p.proargtypes::oid[]) with ordinality as u(t, o)))), '[]'::jsonb)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = ${lit(name)}`);
  const defs = JSON.parse(out);
  fnCache.set(name, defs);
  return defs;
}

function pgArrayLiteral(arr) {
  return '{' + arr.map((x) => (x === null ? 'NULL' : Array.isArray(x) ? pgArrayLiteral(x) : `"${String(typeof x === 'object' ? JSON.stringify(x) : x).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)).join(',') + '}';
}
function typedLiteral(v, type) {
  if (v === null || v === undefined) return `null::${type}`;
  if (/^jsonb?$/.test(type)) return `${lit(JSON.stringify(v))}::${type}`;
  if (type.endsWith('[]')) return `${lit(Array.isArray(v) ? pgArrayLiteral(v) : String(v))}::${type}`;
  return `${lit(typeof v === 'object' ? JSON.stringify(v) : v)}::${type}`;
}

async function rpc(req, res, url, name, body) {
  if (!IDENT.test(name)) throw badRequest('PGRST100', 'invalid function name');
  const args = req.method === 'GET' ? Object.fromEntries(url.searchParams.entries()) : body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const keys = Object.keys(args);
  const defs = await functionDefs(name);
  const def = defs.find((d) => { const names = d.names.slice(0, d.nin); return keys.every((k) => names.includes(k)) && d.nin - d.ndef <= keys.length; });
  if (!def) throw new HttpError(404, { code: 'PGRST202', message: `Could not find the function public.${name}(${keys.join(', ')}) in the schema cache`, details: null, hint: null });
  const names = def.names.slice(0, def.nin);
  const call = `public.${ident(name)}(${keys.map((k) => `${ident(k)} => ${typedLiteral(args[k], def.types[names.indexOf(k)])}`).join(', ')})`;
  if (def.ret === 'void') { await psql(`select ${call};`); return send(res, 204, undefined, {}, req); }
  if (def.retset) {
    const rows = JSON.parse(await psql(`select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) from ${call} r;`));
    return rowsToResponse(req, res, rows);
  }
  const out = await psql(`select to_jsonb(${call});`);
  return send(res, 200, out === '' ? null : JSON.parse(out), {}, req);
}

// ───────────────────────── HTTP plumbing ─────────────────────────
function corsHeaders(req) {
  return {
    'Access-Control-Allow-Origin': req.headers.origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD',
    'Access-Control-Allow-Headers': 'apikey, authorization, x-client-info, x-supabase-api-version, content-type, prefer, accept, accept-profile, content-profile, range, x-requested-with',
    'Access-Control-Expose-Headers': 'Content-Range, X-Supabase-Api-Version',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function send(res, status, body, extra = {}, req = res.__req) {
  const headers = Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, req ? corsHeaders(req) : {}, extra);
  const text = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, Object.assign(headers, { 'Content-Length': Buffer.byteLength(text) }));
  res.end(text);
}

function readBody(req, max = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) { reject(new HttpError(413, { code: 'PGRST000', message: 'body too large' })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handler(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  res.__req = req;
  try {
    if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders(req)); return res.end(); }
    if (url.pathname === '/__stack/health') return send(res, 200, { ok: true, double: 'supabase-shim' }, {}, req);
    const raw = await readBody(req);
    let body = {};
    if (raw) { try { body = JSON.parse(raw); } catch { throw badRequest('PGRST102', 'Empty or invalid json'); } }
    if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url, body);
    if (url.pathname.startsWith('/rest/v1/')) {
      const rest = decodeURIComponent(url.pathname.slice('/rest/v1/'.length)).replace(/\/+$/, '');
      if (rest.startsWith('rpc/')) return await rpc(req, res, url, rest.slice(4), body);
      if (!rest) return send(res, 200, { swagger: '2.0', info: { title: 'supabase-shim' } }, {}, req);
      return await table(req, res, url, rest, body);
    }
    throw new HttpError(404, { code: 404, message: `shim: no route ${req.method} ${url.pathname}` });
  } catch (e) {
    let err = e;
    if (e instanceof PgError) err = httpFromPg(e);
    if (!(err instanceof HttpError)) {
      console.error('[shim] unexpected', e && e.stack ? e.stack : e);
      err = new HttpError(500, { code: 'XX000', message: String(e && e.message || e).slice(0, 300), details: null, hint: null });
    }
    send(res, err.status, err.body, {}, req);
  }
}

/** Binds loopback only (IPv4, and IPv6 when available) so `localhost` resolves to us whichever family the client tries first. */
function start(port = PORT) {
  const bind = (host, optional) => new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', (e) => (optional ? resolve(null) : reject(e)));
    server.listen(port, host, () => resolve(server));
  });
  return bind('127.0.0.1', false).then(async (v4) => {
    const v6 = await bind('::1', true);
    return { close: () => Promise.all([v4, v6].filter(Boolean).map((s) => new Promise((r) => s.close(r)))) };
  });
}

module.exports = { start, signJwt, verifyJwt, JWT_SECRET, OTP_CODE, psql };

if (require.main === module) {
  start().then(() => console.log(`[supabase-shim] TEST DOUBLE listening on http://localhost:${PORT} -> db ${process.env.PGDATABASE || 'stack'}`)).catch((e) => { console.error(e); process.exit(1); });
}
