"use client";

/**
 * A Save or Start tapped while signed out must survive sign-up, the email link (possibly another tab) and onboarding.
 * Stored in localStorage (sessionStorage would not survive a new tab), valid for 24 hours, completed once.
 */
export interface PendingIntent {
  kind: "save" | "start";
  oppId: string;
  /** Where to return the person afterwards (a same-site path). */
  next: string;
  at: number;
}

const KEY = "pv:pending-intent:v1";
export const INTENT_TTL_MS = 24 * 3_600_000;

const safeNext = (n: string) => (n.startsWith("/") && !n.startsWith("//") ? n : "/app");

export function setPendingIntent(i: Omit<PendingIntent, "at">, now = Date.now()): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...i, next: safeNext(i.next), at: now } satisfies PendingIntent));
  } catch {
    /* storage blocked: the ?next= on the sign-up link is still the fallback */
  }
}

export function parseIntent(raw: string | null, now = Date.now()): PendingIntent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<PendingIntent>;
    if ((v.kind !== "save" && v.kind !== "start") || typeof v.oppId !== "string" || !v.oppId || typeof v.at !== "number") return null;
    if (now - v.at > INTENT_TTL_MS || v.at > now + 60_000) return null;
    return { kind: v.kind, oppId: v.oppId, next: safeNext(String(v.next ?? "/app")), at: v.at };
  } catch {
    return null;
  }
}

export function readPendingIntent(now = Date.now()): PendingIntent | null {
  try {
    return parseIntent(window.localStorage.getItem(KEY), now);
  } catch {
    return null;
  }
}

export function clearPendingIntent(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export interface IntentEffects {
  isSaved: (oppId: string) => boolean;
  exists: (oppId: string) => boolean;
  save: (oppId: string) => void;
  start: (oppId: string) => string;
}

export interface IntentResult {
  href: string;
  saved: boolean;
  started: boolean;
}

/** Idempotent: a second call finds the opportunity already saved and does nothing. Always clears the intent. */
export function completeIntent(i: PendingIntent, fx: IntentEffects): IntentResult {
  clearPendingIntent();
  if (!fx.exists(i.oppId)) return { href: "/app/explore", saved: false, started: false };
  let saved = false;
  if (!fx.isSaved(i.oppId)) {
    fx.save(i.oppId);
    saved = true;
  }
  if (i.kind === "start") {
    const id = fx.start(i.oppId);
    return { href: `/app/applications/${id}`, saved, started: true };
  }
  return { href: i.next, saved, started: false };
}
