import { createHash, randomBytes } from "node:crypto";
import { browser, device, normalisePath } from "@/lib/analytics-server";
import { RateLimiter } from "@/lib/widgets/ratelimit";
import { privacySafeSearchTopic } from "@/lib/analytics-privacy";

/**
 * Hardening for the public analytics collector (/api/t) and the search-term sink that feeds the growth tables (security review PUB-03, PUB-04).
 *
 * /api/t is anonymous and its fields flow, after k-anonymity thresholds, into growth_sense_* and from there to an external LLM operator
 * (list_signals, demand reports). Anyone can fabricate five "visitors" by varying the User-Agent, so every free-text field that survives to those tables
 * is attacker-controlled text. This module narrows each of them to a closed character set so that nothing sentence-like (an instruction aimed at the
 * operator, a URL, an e-mail address, a phone number) can be stored, and makes the visitor hash unreversible even when no salt is configured.
 */

/** Per-process random salt used when CRON_SECRET is not configured. Without it the hash input would be only public data (day, IP, UA): an IPv4 space can be enumerated. */
const PROCESS_SALT = randomBytes(32).toString("hex");

/** The salt for the daily visitor hash: the server secret when there is one, a random per-process value otherwise (never an empty string). */
export const analyticsSalt = (env: Record<string, string | undefined> = process.env): string => (env.CRON_SECRET && env.CRON_SECRET.length >= 8 ? env.CRON_SECRET : PROCESS_SALT);

/** sha256(salt:day:ip:ua), 22 base64url characters. The formula is unchanged from the original collector so stored ids keep their meaning when a salt is configured. */
export const visitorHash = (salt: string, day: string, ip: string, ua: string): string => createHash("sha256").update(`${salt}:${day}:${ip}:${ua}`).digest("base64url").slice(0, 22);

/** The client address as the platform reports it. Only ever an input to the hash; never stored or returned. */
export function collectorClientAddress(headers: { get(name: string): string | null }): string {
  const real = headers.get("x-real-ip")?.trim();
  const fwd = (headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim();
  return real || fwd || "";
}

/** Page paths: a site path made only of URL-safe path characters, no percent escapes, no spaces. Anything else is dropped (null), not repaired. */
const PATH_OK = /^\/[A-Za-z0-9._~:\/-]{0,199}$/;
export function sanitizePath(raw: string): string | null {
  const path = normalisePath(raw);
  return PATH_OK.test(path) && !path.includes("..") && !path.includes("//") ? path : null;
}

/** UTM source / medium / campaign: lowercase machine tokens. Free text is dropped. */
const UTM_OK = /^[a-z0-9][a-z0-9_.:+-]{0,59}$/;
export function cleanUtm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return UTM_OK.test(v) ? v : null;
}

const SEARCH_WORD_MAX = 8;
/**
 * Why a site-search term must not be stored, or null when it may be. Mirrors growth_record_search_term() (migration 0111): the database is the
 * authority, this is the cheap first gate. Letters, digits, spaces and a few search punctuation marks only; at most 5 digits in total (so a phone
 * number written with spaces or dashes never passes); at most 8 words; no e-mail, URL, path or long number.
 */
export function searchTermProblem(raw: string): string | null {
  const term = raw.replace(/\s+/g, " ").trim().toLowerCase();
  if (term.length < 2 || term.length > 80) return "length";
  if (/[@/\\]/.test(term)) return "address_or_path";
  if (/[0-9]{6,}/.test(term)) return "long_number";
  if ((term.match(/[0-9]/g) ?? []).length > 5) return "too_many_digits";
  if (!/^[\p{L}\p{N} +#&'.:()-]+$/u.test(term)) return "characters";
  if (term.split(" ").length > SEARCH_WORD_MAX) return "too_many_words";
  if (/\b(https?|www|ftp)\b|\.(com|org|net|edu|gov|io|co|app|me|ng|uk|gh|ke|za)\b/.test(term)) return "web_address";
  return null;
}

export const COLLECT_LIMIT_PER_MIN = 240;
export const COLLECT_MAX_BODY = 2000;
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|curl|wget|python|axios|node-fetch|go-http/i;
const clip = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

export interface CollectDeps {
  enabled: boolean;
  insert: (row: Record<string, unknown>) => Promise<void>;
  recordSearchTerm: (args: { term: string; zero: boolean; visitor: string; country: string | null }) => Promise<void>;
  limiter?: RateLimiter;
  salt?: string;
  now?: () => number;
}

const defaultLimiter = new RateLimiter();
const done = () => new Response(null, { status: 204 });

/**
 * The /api/t request handler: always answers 204 and never tells the caller what was kept. Order: enabled -> bot UA -> per-client limit ->
 * size (declared, then actual) -> shape -> field allow-lists -> insert. The client address only feeds the limiter bucket and the daily hash.
 */
export async function handleCollect(request: Request, deps: CollectDeps): Promise<Response> {
  if (!deps.enabled) return done();
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return done();
  const now = deps.now?.() ?? Date.now();
  const ip = collectorClientAddress(request.headers);
  if (!(deps.limiter ?? defaultLimiter).hit(`t:${ip || "unknown"}`, COLLECT_LIMIT_PER_MIN, 60_000, now).allowed) return done();
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > COLLECT_MAX_BODY) return done();
  const raw = await request.text().catch(() => "");
  if (raw.length > COLLECT_MAX_BODY) return done();
  let b: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return done();
    b = parsed as Record<string, unknown>;
  } catch {
    return done();
  }
  const kind = b.k;
  if (kind !== "view" && kind !== "time" && kind !== "event") return done();
  const path = sanitizePath(String(b.p ?? "/"));
  if (!path || /^\/(admin|api)(\/|$)/.test(path)) return done();
  const ms = kind === "time" ? Math.round(Number(b.ms)) : null;
  if (kind === "time" && (!ms || ms < 500 || ms > 3_600_000)) return done();
  const name = kind === "event" ? clip(b.n, 40)?.replace(/[^a-z0-9_]/g, "") : null;
  if (kind === "event" && !name) return done();

  const rawSession = clip(b.sid, 64);
  const sessionId = rawSession && /^[a-zA-Z0-9_-]{16,64}$/.test(rawSession) ? rawSession : null;
  const day = new Date(now).toISOString().slice(0, 10);
  const visitor = visitorHash(deps.salt ?? analyticsSalt(), day, ip, ua);
  const country = request.headers.get("x-vercel-ip-country");
  const countryOk = country && /^[A-Z]{2}$/.test(country) ? country : null;
  const u = b.u && typeof b.u === "object" ? (b.u as Record<string, unknown>) : {};
  let referrer = clip(b.r, 200);
  try {
    if (referrer) referrer = new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    referrer = null;
  }
  if (referrer && !/^[a-z0-9.-]{1,100}$/.test(referrer)) referrer = null;

  await deps.insert({
    kind,
    visitor,
    session_id: sessionId,
    path,
    name,
    ms,
    referrer: referrer && referrer !== "providia.app" ? referrer : null,
    utm_source: cleanUtm(u.s),
    utm_medium: cleanUtm(u.m),
    utm_campaign: cleanUtm(u.c),
    country: countryOk,
    device: device(ua),
    browser: browser(ua),
    signed_in: b.si === true,
    plus: b.pl === true,
    standalone: b.sa === true,
  }).catch(() => undefined);
  // Search demand, in aggregate only. The term is checked here and again in growth_record_search_term (it refuses personal data and stores no account link;
  // sensing suppresses terms under 5 visitors). `rc` (result count) is reported by the client and only decides the zero/some bucket.
  if (kind === "event" && name === "search") {
    const q = clip(b.q, 80);
    const rc = Number.isFinite(Number(b.rc)) ? Number(b.rc) : null;
    const bucket = privacySafeSearchTopic(q);
    // Even a handcrafted request with private text cannot push that text
    // into growth_search_terms; only fixed, reviewable theme labels survive.
    if (bucket && rc !== null && !searchTermProblem(bucket))
      await deps.recordSearchTerm({ term: bucket, zero: rc === 0, visitor, country: countryOk }).catch(() => undefined);
  }
  return done();
}
