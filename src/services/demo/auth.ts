import type { AccountMethod, AccountRecord, AuthService, CodePurpose, CodeState } from "../types";
import { DEMO_EMAIL_CODE } from "@/lib/config";
import { hashPassword } from "@/lib/store";
import { demoEmail } from "./email";

/**
 * Demo auth. Nothing leaves this browser.
 * - Accounts live in localStorage ("pv:auth:accounts"), passwords only as SHA-256.
 * - Email codes follow the product limits: 60s resend cooldown, 5 codes a day,
 *   10-minute expiry, only the latest code works, 5 wrong tries → 15-minute pause.
 * - The code is always 123456 (the verify screen says so in a demo hint).
 * - The email-quota state comes from Admin → demo controls (ok | slow | capped | queued).
 */

const MIN = 60_000;
export const CODE_LIMITS = { cooldownSec: 60, perDay: 5, expiryMin: 10, maxTries: 5, pauseMin: 15 } as const;

/** Sample accounts (fictional). Password for the email one is shown in a demo hint. */
export const SAMPLE_PASSWORD = "Scholarship-2026";
const SAMPLE_ACCOUNTS: Array<Omit<AccountRecord, "passwordHash"> & { password: string | null }> = [
  { email: "chidera.nwosu@example.com", fullName: "Chidera Nwosu", method: "email", password: SAMPLE_PASSWORD, googleLinked: false, createdAt: Date.UTC(2026, 8, 1), staySignedIn: true, sample: true },
  { email: "ada.okafor@example.com", fullName: "Ada Okafor", method: "google", password: null, googleLinked: true, createdAt: Date.UTC(2026, 7, 12), staySignedIn: true, sample: true },
];

const K_ACC = "pv:auth:accounts";
const K_CODES = "pv:auth:codes";
const K_LAST = "pv:auth:last";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (e: string) => e.trim().toLowerCase();
const today = () => new Date().toISOString().slice(0, 10);

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, v: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}

let samplesReady: Promise<AccountRecord[]> | null = null;
function samples(): Promise<AccountRecord[]> {
  samplesReady ??= Promise.all(
    SAMPLE_ACCOUNTS.map(async ({ password, ...a }) => ({ ...a, passwordHash: password ? await hashPassword(password) : null })),
  );
  return samplesReady;
}

async function accounts(): Promise<AccountRecord[]> {
  const mine = read<AccountRecord[]>(K_ACC, []);
  const s = await samples();
  return [...mine, ...s.filter((x) => !mine.some((m) => m.email === x.email))];
}

interface CodeRec {
  email: string;
  purpose: CodePurpose;
  day: string;
  sent: number;
  lastSentAt: number;
  expiresAt: number;
  tries: number;
  pausedUntil: number | null;
  etaAt: number | null;
  delivery: CodeState["delivery"];
}
type CodeBook = Record<string, CodeRec>;

function book(): CodeBook {
  return read<CodeBook>(K_CODES, {});
}
function toState(r: CodeRec): CodeState {
  const sentToday = r.day === today() ? r.sent : 0;
  return {
    email: r.email,
    purpose: r.purpose,
    expiresAt: r.expiresAt,
    resendAt: r.lastSentAt + CODE_LIMITS.cooldownSec * 1000,
    sentToday,
    remainingToday: Math.max(0, CODE_LIMITS.perDay - sentToday),
    triesLeft: Math.max(0, CODE_LIMITS.maxTries - r.tries),
    pausedUntil: r.pausedUntil && r.pausedUntil > Date.now() ? r.pausedUntil : null,
    etaAt: r.etaAt,
    delivery: r.delivery,
  };
}

/** "About 2:00 pm": the next even hour at least an hour away. */
function cappedUntil(now = Date.now()) {
  const d = new Date(now + 60 * MIN);
  d.setMinutes(0, 0, 0);
  if (d.getHours() % 2) d.setHours(d.getHours() + 1);
  return d.getTime();
}

export function lastAccount(): { email: string; name: string } | null {
  return read<{ email: string; name: string } | null>(K_LAST, null);
}
export function rememberAccount(email: string, name: string) {
  write(K_LAST, { email: norm(email), name });
}

export const demoAuth: AuthService = {
  async lookup(email): Promise<AccountMethod> {
    await wait(350);
    const a = (await accounts()).find((x) => x.email === norm(email));
    if (!a) return "none";
    return a.method === "google" && !a.passwordHash ? "google" : "email";
  },

  async account(email) {
    return (await accounts()).find((x) => x.email === norm(email)) ?? null;
  },

  async passwordLogin(email, password) {
    await wait(600);
    const a = (await accounts()).find((x) => x.email === norm(email));
    if (!a) return { ok: false, reason: "no-account" };
    if (!a.passwordHash) return { ok: false, reason: "google-only" };
    if ((await hashPassword(password)) !== a.passwordHash) return { ok: false, reason: "wrong" };
    rememberAccount(a.email, a.fullName);
    return { ok: true, account: a };
  },

  async requestEmailCode(email, purpose) {
    await wait(500);
    const e = norm(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return { ok: false, reason: "invalid", state: null, retryAt: null };
    const b = book();
    const now = Date.now();
    const prev = b[e];
    const quota = await demoEmail.quota();
    if (prev) {
      const st = toState(prev);
      if (st.pausedUntil) return { ok: false, reason: "paused", state: st, retryAt: st.pausedUntil };
      if (st.resendAt > now) return { ok: false, reason: "cooldown", state: st, retryAt: st.resendAt };
      if (st.remainingToday <= 0) {
        const t = new Date();
        t.setHours(24, 0, 0, 0);
        return { ok: false, reason: "daily-limit", state: st, retryAt: t.getTime() };
      }
    }
    if (quota === "capped") return { ok: false, reason: "capped", state: prev ? toState(prev) : null, retryAt: cappedUntil(now) };
    const sameDay = prev && prev.day === today();
    const rec: CodeRec = {
      email: e,
      purpose,
      day: today(),
      sent: (sameDay ? prev.sent : 0) + 1,
      lastSentAt: now,
      expiresAt: now + CODE_LIMITS.expiryMin * MIN,
      tries: 0,
      pausedUntil: null,
      etaAt: quota === "queued" ? now + 18 * MIN : null,
      delivery: quota === "slow" ? "slow" : quota === "queued" ? "queued" : "sent",
    };
    b[e] = rec;
    write(K_CODES, b);
    return { ok: true, state: toState(rec) };
  },

  async verifyEmailCode(email, code) {
    await wait(500);
    const e = norm(email);
    const b = book();
    const r = b[e];
    if (!r) return { ok: false, reason: "no-code", triesLeft: CODE_LIMITS.maxTries, pausedUntil: null };
    const now = Date.now();
    if (r.pausedUntil && r.pausedUntil > now) return { ok: false, reason: "too-many", triesLeft: 0, pausedUntil: r.pausedUntil };
    if (r.expiresAt < now) return { ok: false, reason: "expired", triesLeft: toState(r).triesLeft, pausedUntil: null };
    if (code !== DEMO_EMAIL_CODE) {
      r.tries += 1;
      if (r.tries >= CODE_LIMITS.maxTries) r.pausedUntil = now + CODE_LIMITS.pauseMin * MIN;
      write(K_CODES, b);
      return r.pausedUntil
        ? { ok: false, reason: "too-many", triesLeft: 0, pausedUntil: r.pausedUntil }
        : { ok: false, reason: "wrong", triesLeft: CODE_LIMITS.maxTries - r.tries, pausedUntil: null };
    }
    // Only the latest code works, and only once.
    r.expiresAt = 0;
    r.tries = 0;
    write(K_CODES, b);
    const a = (await accounts()).find((x) => x.email === e);
    return { ok: true, user: { id: `u_${btoa(e).slice(0, 10)}`, email: e, name: a?.fullName ?? "", method: a?.method ?? "email" } };
  },

  codeState(email) {
    const r = book()[norm(email)];
    return r ? toState(r) : null;
  },

  async signInWithGoogle(account) {
    await wait(1100);
    return { id: `g_${btoa(norm(account.email)).slice(0, 10)}`, email: norm(account.email), name: account.name, method: "google" };
  },

  async saveAccount(rec) {
    const mine = read<AccountRecord[]>(K_ACC, []);
    const r = { ...rec, email: norm(rec.email) };
    write(K_ACC, [r, ...mine.filter((m) => m.email !== r.email)]);
    rememberAccount(r.email, r.fullName);
  },

  async signOut() {
    await wait(200);
  },
};

/** Demo helpers for the verify screen (not part of the service contract). */
export const demoAuthTools = {
  /** Make the current code expire now (3.3 state). */
  expireCode(email: string) {
    const b = book();
    const r = b[norm(email)];
    if (r) {
      // As if ten minutes had passed: the code is dead and the resend cooldown is over.
      r.expiresAt = Date.now() - 1;
      r.lastSentAt = Date.now() - (CODE_LIMITS.expiryMin + 1) * MIN;
      write(K_CODES, b);
    }
  },
  /** Clear limits for an email (demo reset). */
  reset(email: string) {
    const b = book();
    delete b[norm(email)];
    write(K_CODES, b);
  },
};
