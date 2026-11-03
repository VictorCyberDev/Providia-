"use client";
import type { AccountMethod, AccountRecord, AuthService, CodePurpose, CodeState, SessionUser } from "../types";
import { getDraft } from "@/components/auth/signupDraft";
import { hashPassword, getState } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { getCaptchaToken } from "@/lib/captcha";

/**
 * Real accounts on Supabase Auth.
 * - Email codes: Supabase sends a 6-digit code once the "Magic Link" and "Confirm signup" templates include
 *   {{ .Token }} (needs custom SMTP). Until then the email carries a sign-in link back to the same page;
 *   `watchLinkSignIn` finishes the step when it's tapped. Codes never go by SMS or WhatsApp.
 * - Passwords: the app sends the SHA-256 of the password (the same hash the sign-up flow keeps) and
 *   Supabase stores it with bcrypt. The plain password never leaves the device.
 * - Resend cooldown and wrong-try counts are mirrored locally so the verify screen can show timers;
 *   Supabase enforces its own rate limits server-side.
 */

const MIN = 60_000;
export const CODE_LIMITS = { cooldownSec: 60, perDay: 5, expiryMin: 10, maxTries: 5, pauseMin: 15 } as const;
const K_CODES = "pv:auth:codes";
const K_LAST = "pv:auth:last";
const norm = (e: string) => e.trim().toLowerCase();
const today = () => new Date().toISOString().slice(0, 10);

interface CodeRec {
  email: string;
  purpose: CodePurpose;
  day: string;
  sent: number;
  lastSentAt: number;
  expiresAt: number;
  tries: number;
  pausedUntil: number | null;
}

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
const book = () => read<Record<string, CodeRec>>(K_CODES, {});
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
    etaAt: null,
    delivery: "sent",
  };
}

export function lastAccount(): { email: string; name: string } | null {
  return read<{ email: string; name: string } | null>(K_LAST, null);
}
export function rememberAccount(email: string, name: string) {
  write(K_LAST, { email: norm(email), name });
}

function sb() {
  const c = supabase();
  if (!c) throw new Error("Supabase is not configured");
  return c;
}

type SbUser = { id: string; email?: string | null; created_at?: string; user_metadata?: Record<string, unknown>; app_metadata?: { provider?: string; providers?: string[] } };

function recordFrom(u: SbUser, passwordHash: string | null): AccountRecord {
  const providers = u.app_metadata?.providers ?? [];
  return {
    email: norm(u.email ?? ""),
    fullName: String(u.user_metadata?.full_name ?? u.user_metadata?.name ?? ""),
    method: providers.includes("email") || passwordHash ? "email" : providers.includes("google") ? "google" : "email",
    passwordHash,
    googleLinked: providers.includes("google"),
    createdAt: u.created_at ? Date.parse(u.created_at) : Date.now(),
    staySignedIn: true,
  };
}
const sessionUser = (u: SbUser): SessionUser => {
  const r = recordFrom(u, null);
  return { id: u.id, email: r.email, name: r.fullName, method: r.method };
};

/** True when this page was opened from the sign-in link in the email (Supabase adds ?code=). */
export function openedFromEmailLink(): boolean {
  return !!supabase() && typeof window !== "undefined" && new URL(window.location.href).searchParams.has("code");
}

/**
 * Calls `cb` once when `email` becomes signed in through the email link, in this tab (the link opened
 * here) or another tab of the same browser. Returns an unsubscribe function.
 */
export function watchLinkSignIn(email: string, cb: (u: SessionUser) => void): () => void {
  const c = supabase();
  if (!c) return () => {};
  const e = norm(email);
  let done = false;
  const fire = (u: SbUser | null | undefined) => {
    if (done || !u || norm(u.email ?? "") !== e) return;
    done = true;
    cb(sessionUser(u));
  };
  if (openedFromEmailLink()) {
    void c.auth.getSession().then(({ data }) => {
      fire(data.session?.user);
      const url = new URL(window.location.href);
      url.searchParams.delete("code");
      window.history.replaceState(null, "", url.toString());
    });
  }
  const { data } = c.auth.onAuthStateChange((ev, session) => {
    if (ev === "SIGNED_IN") fire(session?.user);
  });
  return () => {
    done = true;
    data.subscription.unsubscribe();
  };
}

export const supabaseAuth: AuthService = {
  async lookup(email): Promise<AccountMethod> {
    const { data, error } = await sb().rpc("account_method", { p_email: norm(email) });
    if (error) return "none";
    return (data as AccountMethod) ?? "none";
  },

  async account(email) {
    const { data } = await sb().auth.getUser();
    if (data.user && norm(data.user.email ?? "") === norm(email)) return recordFrom(data.user, null);
    const method = await this.lookup(email);
    if (method === "none") return null;
    const last = lastAccount();
    return { email: norm(email), fullName: last?.email === norm(email) ? last.name : "", method: method === "google" ? "google" : "email", passwordHash: null, googleLinked: method === "google", createdAt: Date.now(), staySignedIn: true };
  },

  async passwordLogin(email, password) {
    const e = norm(email);
    const hash = await hashPassword(password);
    const captchaToken = await getCaptchaToken().catch(() => undefined);
    const { data, error } = await sb().auth.signInWithPassword({ email: e, password: hash, ...(captchaToken ? { options: { captchaToken } } : {}) });
    if (error || !data.user) {
      const method = await this.lookup(e);
      if (method === "none") return { ok: false, reason: "no-account" };
      if (method === "google") return { ok: false, reason: "google-only" };
      return { ok: false, reason: "wrong" };
    }
    const rec = recordFrom(data.user, hash);
    rememberAccount(rec.email, rec.fullName);
    return { ok: true, account: rec };
  },

  async requestEmailCode(email, purpose) {
    const e = norm(email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return { ok: false, reason: "invalid", state: null, retryAt: null };
    const b = book();
    const prev = b[e];
    const now = Date.now();
    if (prev) {
      const st = toState(prev);
      if (st.pausedUntil) return { ok: false, reason: "paused", state: st, retryAt: st.pausedUntil };
      if (st.resendAt > now) return { ok: false, reason: "cooldown", state: st, retryAt: st.resendAt };
    }
    const d = getDraft();
    const referral = getState().referral?.referredBy;
    const captchaToken = await getCaptchaToken().catch(() => undefined);
    const here = new URL(window.location.href);
    here.searchParams.delete("code");
    const { error } = await sb().auth.signInWithOtp({
      email: e,
      options:
        purpose === "signup"
          ? { captchaToken, emailRedirectTo: here.toString(), shouldCreateUser: true, data: { full_name: d.fullName, ...(referral ? { ref: referral } : {}), country: d.country, country_source: d.countrySource, level: d.level } }
          : { captchaToken, emailRedirectTo: here.toString(), shouldCreateUser: false },
    });
    if (error) {
      const wait = Number(error.message.match(/after (\d+) seconds/)?.[1] ?? 0);
      if (error.status === 429 || wait) {
        const retryAt = now + (wait || 60) * 1000;
        return { ok: false, reason: "cooldown", state: prev ? toState(prev) : null, retryAt };
      }
      return { ok: false, reason: "capped", state: prev ? toState(prev) : null, retryAt: now + 10 * MIN };
    }
    const sameDay = prev && prev.day === today();
    const rec: CodeRec = { email: e, purpose, day: today(), sent: (sameDay ? prev.sent : 0) + 1, lastSentAt: now, expiresAt: now + CODE_LIMITS.expiryMin * MIN, tries: 0, pausedUntil: null };
    b[e] = rec;
    write(K_CODES, b);
    return { ok: true, state: toState(rec) };
  },

  async verifyEmailCode(email, code) {
    const e = norm(email);
    const b = book();
    const r = b[e];
    const now = Date.now();
    if (r?.pausedUntil && r.pausedUntil > now) return { ok: false, reason: "too-many", triesLeft: 0, pausedUntil: r.pausedUntil };
    const { data, error } = await sb().auth.verifyOtp({ email: e, token: code.trim(), type: "email" });
    if (error || !data.user) {
      if (r) {
        r.tries += 1;
        if (r.tries >= CODE_LIMITS.maxTries) r.pausedUntil = now + CODE_LIMITS.pauseMin * MIN;
        write(K_CODES, b);
      }
      if (/expired/i.test(error?.message ?? "") && r && r.expiresAt < now) return { ok: false, reason: "expired", triesLeft: toState(r).triesLeft, pausedUntil: null };
      return r?.pausedUntil
        ? { ok: false, reason: "too-many", triesLeft: 0, pausedUntil: r.pausedUntil }
        : { ok: false, reason: "wrong", triesLeft: r ? Math.max(0, CODE_LIMITS.maxTries - r.tries) : CODE_LIMITS.maxTries - 1, pausedUntil: null };
    }
    if (r) {
      r.expiresAt = 0;
      r.tries = 0;
      write(K_CODES, b);
    }
    return { ok: true, user: sessionUser(data.user) };
  },

  codeState(email) {
    const r = book()[norm(email)];
    return r ? toState(r) : null;
  },

  async signInWithGoogle() {
    // Redirects to Google; the session is picked up when the browser comes back.
    const next = new URL(window.location.href).searchParams.get("next");
    const back = new URL("/auth/google", window.location.origin);
    if (next) back.searchParams.set("next", next);
    await sb().auth.signInWithOAuth({ provider: "google", options: { redirectTo: back.toString() } });
    return new Promise<SessionUser>(() => {});
  },

  async saveAccount(rec) {
    const { data } = await sb().auth.getSession();
    if (data.session) {
      await sb().auth.updateUser({
        ...(rec.passwordHash ? { password: rec.passwordHash } : {}),
        data: { full_name: rec.fullName },
      });
    }
    rememberAccount(rec.email, rec.fullName);
  },

  async signOut() {
    await sb().auth.signOut();
  },
};
