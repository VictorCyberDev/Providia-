/**
 * First-party, cookieless analytics (client side). Nothing is stored on the device; the server turns the
 * request into a visitor id that changes every day. Sends with sendBeacon so it never slows a page.
 * Usage: track("letter_start") for a feature; page views and time on page are sent by <Tracker />.
 */
type Kind = "view" | "time" | "event";
let ctx = { si: false, pl: false };
export const setTrackContext = (c: { si: boolean; pl: boolean }) => void (ctx = c);

const isOff = () => typeof window === "undefined" || /^\/admin(\/|$)/.test(location.pathname) || navigator.webdriver === true;

export function send(k: Kind, extra: Record<string, unknown> = {}) {
  if (isOff()) return;
  const body = JSON.stringify({
    k,
    p: (extra.p as string) ?? location.pathname,
    si: ctx.si,
    pl: ctx.pl,
    sa: matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    ...extra,
  });
  try {
    if (navigator.sendBeacon?.(`/api/t`, new Blob([body], { type: "text/plain" }))) return;
  } catch {
    /* fall through */
  }
  void fetch("/api/t", { method: "POST", body, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => undefined);
}

/** Count a feature being used (e.g. "interview_start"). Names: lowercase words joined by _. */
export function track(name: string) {
  send("event", { n: name });
}
