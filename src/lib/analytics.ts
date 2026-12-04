import { optionalAnalyticsAllowed, privacySafeSearchTopic } from "@/lib/analytics-privacy";
/**
 * First-party, privacy-light analytics (client side). A random id is kept only in
 * sessionStorage so one browser tab/session can be measured accurately; it is not
 * persisted across browser sessions and is not shared with third parties. The server
 * separately derives a daily visitor id without storing the IP address. Sends with
 * sendBeacon so analytics never blocks navigation.
 *
 * Usage: track("letter_start") for a feature; page views and time on page are sent
 * by <Tracker />.
 */
type Kind = "view" | "time" | "event";
let ctx = { si: false, pl: false };
export const setTrackContext = (c: { si: boolean; pl: boolean }) => void (ctx = c);

const SESSION_KEY = "pv:analytics-session:v1";
const deviceAnalyticsConsent = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem("pv:state:v2");
    if (!raw) return false;
    const state: unknown = JSON.parse(raw);
    if (!state || typeof state !== "object") return false;
    return optionalAnalyticsAllowed((state as { cookieConsent?: unknown }).cookieConsent);
  } catch { return false; }
};
// Optional analytics is silent until the user explicitly opts in. Consent
// withdrawal applies to the NEXT event; this code does not gate auth/security logs.
const isOff = () => typeof window === "undefined" || /^\/admin(\/|$)/.test(location.pathname) || navigator.webdriver === true || !deviceAnalyticsConsent();

function sessionId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    // Analytics must never break the product if storage is blocked.
    return null;
  }
}

/** Returns whether this event reached the transport, not whether it was delivered. */
export function send(k: Kind, extra: Record<string, unknown> = {}): boolean {
  if (isOff()) return false;
  const body = JSON.stringify({
    k,
    p: (extra.p as string) ?? location.pathname,
    sid: sessionId(),
    si: ctx.si,
    pl: ctx.pl,
    sa: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    ...extra,
  });
  try {
    if (navigator.sendBeacon?.("/api/t", new Blob([body], { type: "text/plain" }))) return true;
  } catch {
    /* fall through */
  }
  void fetch("/api/t", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => undefined);
  return true;
}

/** Count a feature being used. Optional properties stay first-party and should never contain sensitive data. */
export function track(name: string, ...args: [properties?: Record<string, string | number | boolean | null>]) {
  const properties = args[0] ?? {};
  send("event", { n: name, ...properties });
}

/** A submitted search. No raw queries or personal text are transmitted.
 * A small allowlisted topic bucket provides demand signals without PII.
 */
export function trackSearch(term: string, results: number) {
  const topic = privacySafeSearchTopic(term);
  send("event", {
    n: "search",
    ...(topic ? { q: topic } : {}),
    rc: Math.max(0, Math.floor(results)),
  });
}
