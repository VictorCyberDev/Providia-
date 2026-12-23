import type { Metadata } from "next";
import { countryName, type Opportunity } from "@/data";
import { kindOfOpportunity, opportunityKindLabel } from "@/lib/search/taxonomy";
import { audienceOf } from "@/data/global";
import { formatDate } from "@/lib/format";
import type { Guide } from "@/content/guides";

/**
 * Search-friendly titles and descriptions for scholarship and guide pages, written the way people search:
 * "Fully Funded [Scholarship] in the [Country] for International Students".
 */
const THE = new Set(["GB", "US", "NL", "AE", "PH", "CZ", "DO", "BS", "GM"]);
const place = (code: string) => (!code || code === "XX" ? "" : `${THE.has(code) ? "the " : ""}${countryName(code)}`);
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:.-]+\S*$/, "")}…`);

export function scholarshipTitle(o: Opportunity): string {
  const name = o.shortTitle || o.title;
  const funded = o.funding === "full" && !/fully funded/i.test(name) ? "Fully Funded " : "";
  const where = place(o.country);
  return `${funded}${name}${where ? ` in ${where}` : ""} for ${audienceOf(o)}`;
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
  if (o.trust === "warning") return { title: `Warning: likely scam — ${o.shortTitle}`, description: "Scam Shield flagged this listing. Don’t pay or share bank details.", robots: { index: false } };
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

export function scholarshipIntentMetadata(o: Opportunity, path: string): Metadata {
  // One canonical per programme; fact-led snippets for live collector records rather than
  // repetitive "fully funded in X for international students" boilerplate.
  const name = o.shortTitle || o.title;
  const day = formatDate(o.deadline, { day: "numeric", month: "short", year: "numeric" });
  const title = clip(`${name} — ${day} Deadline & Eligibility`, 78);
  const funded = o.amountText?.trim() ? `${o.amountText.trim()}. ` : "";
  const eligibility = o.eligibility.note || o.summary;
  const description = clip(`Apply by ${day}. ${funded}${eligibility} Read the official rules and get ready on Providia.`, 158);
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Metadata for opportunities that are not scholarships. The type label follows the verified taxonomy. */
export function opportunityMetadata(o: Opportunity, path: string): Metadata {
  const kind = kindOfOpportunity(o);
  if (kind === "scholarship") return scholarshipMetadata(o, path);

  const name = o.shortTitle || o.title;
  const typeLabel = opportunityKindLabel(kind);
  const title = clip(`${name} — ${typeLabel} details, eligibility & deadline`, 78);
  const deadline = o.deadline
    ? `Deadline ${formatDate(o.deadline, { day: "numeric", month: "short", year: "numeric" })}.`
    : "Check the official source for current application dates.";
  const description = clip([
    o.provider ? `${typeLabel[0]?.toUpperCase()}${typeLabel.slice(1)} from ${o.provider}.` : `Explore this ${typeLabel}.`,
    o.amountText?.trim() ? `Published support: ${o.amountText.trim()}.` : "",
    deadline,
    o.eligibility.note || o.summary,
    "Review the official requirements and application route on Providia.",
  ].filter(Boolean).join(" "), 158);

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Automated detail pages use the same type-aware metadata rules as editorial pages. */
export function opportunityIntentMetadata(o: Opportunity, path: string): Metadata {
  return kindOfOpportunity(o) === "scholarship"
    ? scholarshipIntentMetadata(o, path)
    : opportunityMetadata(o, path);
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
