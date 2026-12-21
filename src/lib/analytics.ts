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
const isOff = () => typeof window === "undefined" || /^\/admin(\/|$)/.test(location.pathname) || navigator.webdriver === true;

export function analyticsSessionId(): string | null {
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

export function send(k: Kind, extra: Record<string, unknown> = {}) {
  if (isOff()) return;
  const body = JSON.stringify({
    k,
    p: (extra.p as string) ?? location.pathname,
    sid: analyticsSessionId(),
    si: ctx.si,
    pl: ctx.pl,
    sa: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    ...extra,
  });
  try {
    if (navigator.sendBeacon?.("/api/t", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    /* fall through */
  }
  void fetch("/api/t", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => undefined);
}

/** Count a feature being used. Optional properties stay first-party and should never contain sensitive data. */
export function track(name: string, ...args: [properties?: Record<string, string | number | boolean | null>]) {
  const properties = args[0] ?? {};
  send("event", { n: name, ...properties });
}

/** A submitted search: the term (max 80 chars) and how many listings it returned, so zero-result demand can be seen in aggregate. */
export function trackSearch(term: string, results: number) {
  send("event", { n: "search", q: term.slice(0, 80), rc: Math.max(0, Math.floor(results)) });
}
