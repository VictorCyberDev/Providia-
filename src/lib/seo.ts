import type { Metadata } from "next";
import { countryName, type Opportunity } from "@/data";
import { audienceOf } from "@/data/global";
import { formatDate } from "@/lib/format";
import type { Guide } from "@/content/guides";

/**
 * Search-friendly titles and descriptions for scholarship and guide pages, written the way people search:
 * "Fully Funded [Scholarship] in the [Country] for International Students".
 */
const THE = new Set(["GB", "US", "NL", "AE", "PH", "CZ", "DO", "BS", "GM"]);
const place = (code: string) => (!code || code === "XX" ? "" : `${THE.has(code) ? "the " : ""}${countryName(code)}`);
/** Shared title/description truncation. Exported so other templated page types (e.g. /learn) can cap their own titles the same way. */
export const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:.-]+\S*$/, "")}…`);

/**
 * Capped at 60 chars so the final <title> (this plus the root layout's " · Providia" template, ~11 more
 * chars) stays within Google's ~60-character display limit instead of being truncated mid-word in the SERP.
 */
export function scholarshipTitle(o: Opportunity): string {
  const name = o.shortTitle || o.title || "Opportunity";
  const funded = o.funding === "full" && !/fully funded/i.test(name) ? "Fully Funded " : "";
  const where = place(o.country);
  const full = `${funded}${name}${where ? ` in ${where}` : ""} for ${audienceOf(o)}`;
  return clip(full, 60);
}

export function scholarshipDescription(o: Opportunity): string {
  const who = audienceOf(o).replace(/ Students$/, " students");
  const parts = [
    o.amountText && `${o.amountText}.`,
    `Open to ${who}`,
    o.deadline && `· deadline ${formatDate(o.deadline, { day: "numeric", month: "long", year: "numeric" })}.`,
    `Eligibility, documents and how to apply, checked against the official ${o.provider} page.`,
  ].filter(Boolean);
  return clip(parts.join(" ").replace(/\s+·/g, " ·"), 158);
}

export function scholarshipMetadata(o: Opportunity, path: string): Metadata {
  if (o.trust === "warning") return { title: clip(`Warning: likely scam — ${o.shortTitle || o.title || "listing"}`, 60), description: "Scam Shield flagged this listing. Don’t pay or share bank details.", robots: { index: false } };
  const title = scholarshipTitle(o);
  const description = scholarshipDescription(o);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Last-resort metadata when a collector record is too malformed for the normal builders above to trust. Always a real <title>, canonical and OG/Twitter tags — never a blank <head>. */
function fallbackScholarshipMetadata(o: Opportunity | undefined, path: string): Metadata {
  const title = clip((o?.shortTitle || o?.title || "Opportunity") + " — Deadline & Eligibility", 60);
  const description = "Deadline, eligibility and how to apply. Read the official rules and get ready on Providia.";
  return { title, description, alternates: { canonical: path }, openGraph: { type: "article", title, description, url: path }, twitter: { card: "summary_large_image", title, description } };
}

export function scholarshipIntentMetadata(o: Opportunity, path: string): Metadata {
  // One canonical per programme; fact-led snippets for live collector records rather than
  // repetitive "fully funded in X for international students" boilerplate.
  try {
    const name = o.shortTitle || o.title;
    if (!name) return fallbackScholarshipMetadata(o, path);
    const day = formatDate(o.deadline, { day: "numeric", month: "short", year: "numeric" });
    const title = clip(`${name} — ${day} Deadline & Eligibility`, 60);
    const funded = o.amountText?.trim() ? `${o.amountText.trim()}. ` : "";
    const eligibility = o.eligibility?.note || o.summary || "";
    const description = clip(`Apply by ${day}. ${funded}${eligibility} Read the official rules and get ready on Providia.`, 158);
    return {
      title,
      description,
      alternates: { canonical: path },
      openGraph: { type: "article", title, description, url: path },
      twitter: { card: "summary_large_image", title, description },
    };
  } catch {
    // A malformed collector record (missing/odd field) must never blank the page's title, canonical or OG
    // tags — that's worse for discovery than a generic-but-real title. See docs/SEO-FIXES.md.
    return fallbackScholarshipMetadata(o, path);
  }
}

export function guideMetadata(g: Guide): Metadata {
  const description = clip(g.description, 158);
  return {
    title: g.title,
    description,
    alternates: { canonical: `/guides/${g.slug}` },
    openGraph: { type: "article", title: g.title, description, url: `/guides/${g.slug}`, modifiedTime: g.updated },
    twitter: { card: "summary_large_image", title: g.title, description },
  };
}
