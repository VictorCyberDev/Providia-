/** Pure URL helpers for the source network. No I/O. */

const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|source$)/i;

export function normalizeSourceUrl(raw: string): string {
  const u = new URL(raw);
  u.hash = "";
  u.hostname = u.hostname.toLowerCase();
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, "");
  return u.toString();
}

/** Lower-case host without a leading "www." and without a trailing dot. "" when the URL cannot be parsed. */
export function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/\.$/, "").replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** Same site means the same host once "www." is ignored. A different subdomain is a different site on purpose. */
export function sameSite(a: string, b: string): boolean {
  const x = siteOf(a);
  return x !== "" && x === siteOf(b);
}

/** Does `host` equal `domain` or sit beneath it ("apply.example.org" is under "example.org")? */
export function hostUnderDomain(host: string, domain: string): boolean {
  const h = host.replace(/\.$/, "").replace(/^www\./, "").toLowerCase();
  const d = domain.replace(/\.$/, "").replace(/^www\./, "").toLowerCase();
  return h !== "" && d !== "" && (h === d || h.endsWith(`.${d}`));
}
