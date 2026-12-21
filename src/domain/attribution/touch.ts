/**
 * Attribution touches. A touch is what we learn from how someone arrived: explicit campaign tags, a referral code, or an external
 * referrer. Direct visits carry no signal and produce no touch, so unknown stays unknown instead of being labelled "direct".
 * Privacy: only the referrer HOST and the landing PATH (never the query string) are kept. All values are length-bounded and character-limited.
 */
export interface Touch {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  ref: string | null;
  referrerHost: string | null;
  landing: string;
  at: string;
  sessionId?: string;
}

const TAG = /^[A-Za-z0-9._~:+\- ]{1,80}$/;
const REF = /^[a-z0-9]{3,40}$/;
const clean = (v: string | null | undefined): string | null => {
  const s = (v ?? "").trim();
  return s && TAG.test(s) ? s.toLowerCase().slice(0, 80) : null;
};
const host = (u: string | null | undefined): string | null => {
  try {
    return u ? new URL(u).hostname.toLowerCase().replace(/^www\./, "").slice(0, 120) : null;
  } catch {
    return null;
  }
};

export function parseTouch(href: string, referrer: string | null | undefined, now: Date = new Date()): Touch | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const q = url.searchParams;
  const ref = (q.get("ref") ?? "").toLowerCase();
  const own = url.hostname.replace(/^www\./, "");
  const refHost = host(referrer);
  const external = refHost && refHost !== own ? refHost : null;
  const source = clean(q.get("utm_source"));
  const medium = clean(q.get("utm_medium"));
  const campaign = clean(q.get("utm_campaign"));
  const refCode = REF.test(ref) ? ref : null;
  if (!source && !medium && !campaign && !refCode && !external) return null;
  return { source, medium, campaign, ref: refCode, referrerHost: external, landing: url.pathname.slice(0, 200), at: now.toISOString() };
}

/** Validates a touch received from a browser; returns null when it is malformed. The server never trusts the client's shape. */
export function validTouch(x: unknown): Touch | null {
  if (!x || typeof x !== "object") return null;
  const t = x as Record<string, unknown>;
  const s = (k: string) => (typeof t[k] === "string" ? (t[k] as string) : null);
  const at = s("at");
  const landing = s("landing");
  if (!at || Number.isNaN(Date.parse(at)) || !landing || !landing.startsWith("/") || landing.length > 200 || /[?#\s]/.test(landing)) return null;
  const ref = s("ref");
  const rh = s("referrerHost");
  const out: Touch = {
    source: clean(s("source")),
    medium: clean(s("medium")),
    campaign: clean(s("campaign")),
    ref: ref && REF.test(ref) ? ref : null,
    referrerHost: rh && /^[a-z0-9.-]{1,120}$/.test(rh) ? rh : null,
    landing,
    at: new Date(at).toISOString(),
    ...(s("sessionId") && /^[A-Za-z0-9_-]{16,64}$/.test(s("sessionId")!) ? { sessionId: s("sessionId")! } : {}),
  };
  return out.source || out.medium || out.campaign || out.ref || out.referrerHost ? out : null;
}

/** Channel label for reports. "unknown" is a real state: no touch was recorded. */
export function channelOfTouch(t: Touch | null): string {
  if (!t) return "unknown";
  if (t.ref) return "referral";
  if (t.medium && /^(cpc|ppc|paid)/.test(t.medium)) return "paid";
  if (t.medium === "email") return "email";
  if (t.medium && /(partner|creator|ambassador|campus|community)/.test(t.medium)) return t.medium;
  if (t.source) return t.source;
  if (t.referrerHost && /(google|bing|duckduckgo|yahoo|ecosia|baidu|yandex)\./.test(t.referrerHost)) return "organic_search";
  if (t.referrerHost) return `referral_site:${t.referrerHost}`;
  return "unknown";
}
