/** Fetching pages politely and turning HTML into plain text and links. Server only. */
const UA = "Mozilla/5.0 (compatible; ProvidiaBot/1.0; +https://providia.app/editorial)";

export async function fetchPage(url: string, { timeoutMs = 15_000, maxBytes = 1_500_000 } = {}): Promise<{ url: string; status: number; html: string } | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    const type = res.headers.get("content-type") ?? "";
    if (!/html|xml|text/i.test(type)) return { url: res.url, status: res.status, html: "" };
    const buf = await res.arrayBuffer();
    return { url: res.url, status: res.status, html: new TextDecoder().decode(buf.slice(0, maxBytes)) };
  } catch {
    return null;
  }
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
export const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m),
  );

/** Main readable text: drops scripts, styles, nav, header, footer, forms and asides. */
export function htmlToText(html: string, max = 9000): string {
  const body = (html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|aside|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, " ");
  return decode(body)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

export const titleOf = (html: string) => decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();

/** Outbound links with their anchor text, excluding the site's own pages, social sharing and ads. */
export function outboundLinks(html: string, pageUrl: string, max = 40): Array<{ url: string; text: string }> {
  const own = hostOf(pageUrl);
  const seen = new Set<string>();
  const out: Array<{ url: string; text: string }> = [];
  const body = html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html;
  for (const m of body.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try {
      u = new URL(decode(m[1]!), pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(u.protocol)) continue;
    const h = hostOf(u.href);
    if (!h || h === own || SKIP_HOSTS.some((s) => h === s || h.endsWith(`.${s}`))) continue;
    const key = u.href.split("#")[0]!;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ url: key, text: decode(m[2]!.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 80) });
    if (out.length >= max) break;
  }
  return out;
}

const SKIP_HOSTS = ["facebook.com", "twitter.com", "x.com", "t.me", "whatsapp.com", "wa.me", "pinterest.com", "instagram.com", "youtube.com", "tiktok.com", "linkedin.com", "google.com", "doubleclick.net", "googlesyndication.com", "amazon.com", "bit.ly", "wordpress.org", "gravatar.com", "addtoany.com", "feedburner.com"];

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** A stable key for "the same official page": host + path, no query, no trailing slash. */
export function officialKey(url: string): string {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "").toLowerCase()}`;
  } catch {
    return url.toLowerCase();
  }
}

/** A loose key for "the same programme": lowercase words without years or filler. */
export const titleKey = (t: string) =>
  t
    .toLowerCase()
    .replace(/\b(19|20)\d{2}(\/\d{2,4})?\b/g, " ")
    .replace(/\b(the|for|of|and|in|to|a|an|programme|program|scholarships?|applications?|now|open|call|apply|fully|funded)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** RSS/Atom items: title, link, date. */
export function feedItems(xml: string): Array<{ title: string; url: string; published: string | null }> {
  const items = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]);
  const entries = items.length ? items : [...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((m) => m[0]);
  return entries
    .map((it) => {
      const title = decode((it.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "")).trim();
      const link = (it.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? it.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1] ?? "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
      const date = it.match(/<(pubDate|published|updated)>([\s\S]*?)<\/\1>/i)?.[2]?.trim() ?? null;
      const d = date ? new Date(date) : null;
      return { title, url: link, published: d && !isNaN(d.getTime()) ? d.toISOString() : null };
    })
    .filter((x) => x.title && /^https?:\/\//.test(x.url));
}
