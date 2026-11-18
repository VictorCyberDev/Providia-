/** Fetching pages politely and turning HTML into plain text and links. Server only. */
import { DEFAULT_CONTENT_TYPES, DEFAULT_USER_AGENT, safeFetch } from "../sources/safe-fetch";

// What fetchPage has always read: HTML, XML and RSS/Atom feeds, plain text.
const PAGE_TYPES = [...DEFAULT_CONTENT_TYPES, "application/rss+xml", "application/atom+xml", "application/rdf+xml", "text/markdown"];

/**
 * Fetch a page that may come from an untrusted place (a feed, a search result, a scraped link). Goes through the SSRF-safe
 * fetcher: every resolved address must be public, every redirect hop is re-validated, the connection is pinned to the
 * validated address, and size and time are capped. Same return shape as before; null on any failure.
 *
 * Compatibility: discovery still reads plain-http public pages (allowHttp, default ports only) and keeps the first
 * maxBytes of a larger page instead of failing. Rechecks of known sources (src/lib/sources/recheck.ts) use https only and
 * never truncate.
 */
export async function fetchPage(url: string, { timeoutMs = 15_000, maxBytes = 1_500_000 } = {}): Promise<{ url: string; status: number; html: string } | null> {
  const res = await safeFetch(url, { timeoutMs, maxBytes, truncate: true, allowHttp: true, allowedContentTypes: PAGE_TYPES, userAgent: DEFAULT_USER_AGENT });
  if (res.ok) return { url: res.finalUrl, status: res.status, html: res.body };
  // A page of a type we do not read still tells the caller its status, as before.
  if (res.reason === "unsupported_content_type" && res.status !== undefined) return { url: res.redirects.at(-1)?.to ?? url, status: res.status, html: "" };
  return null;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
export const decode = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (ENT[e.toLowerCase()] ?? m),
  );

/** Recover scholarship details from structured data when the page is client-rendered.
 * Only extract literal metadata present in the fetched official HTML. Never infer
 * an application window or a deadline from an unrelated page. */
export function structuredPageText(html: string): string {
  const fragments: string[] = [];
  for (const m of html.matchAll(/<meta\\b[^>]*>/gi)) {
    const tag = m[0];
    const name = tag.match(/(?:name|property)=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/content=["']([^"']+)["']/i)?.[1];
    if (name && content && /^(description|og:title|og:description|twitter:title|twitter:description)$/.test(name)) {
      fragments.push(decode(content));
    }
  }
  for (const m of html.matchAll(/<script\\b[^>]*type=["']application\\/ld\\+json["'][^>]*>([\\s\\S]*?)<\\/script>/gi)) {
    try {
      const value: unknown = JSON.parse(m[1]!.replace(/&quot;/g, '"'));
      const walk = (node: unknown, depth: number): void => {
        if (depth > 5 || fragments.length > 100 || node == null) return;
        if (Array.isArray(node)) { for (const child of node.slice(0, 20)) walk(child, depth + 1); return; }
        if (typeof node !== "object") return;
        for (const [key, child] of Object.entries(node)) {
          if (/^(name|headline|description|startDate|endDate|datePublished|dateModified|applicationDeadline|educationalCredentialAwarded)$/i.test(key) && typeof child === "string") fragments.push(child.slice(0, 1000));
          else if (typeof child === "object") walk(child, depth + 1);
        }
      };
      walk(value, 0);
    } catch { /* Malformed JSON-LD is ignored. */ }
  }
  return fragments.join("\\n").slice(0, 6000);
}

/** Main readable text: drops scripts, styles, nav, header, footer, forms and asides. */
export function htmlToText(html: string, max = 9000): string {
  const body = (html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|aside|iframe)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<[^>]+>/g, " ");
  const visible = decode(body)
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const structured = structuredPageText(html);
  return [visible, structured].filter(Boolean).join("\\n").slice(0, max);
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
