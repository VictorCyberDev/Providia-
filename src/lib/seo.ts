import type { Metadata } from "next";
import { countryName, type Opportunity } from "@/data";
import { audienceOf } from "@/data/global";
import { formatDate } from "@/lib/format";
import type { Guide } from "@/content/guides";
import { editorialProfile, opportunitySearchTerms } from "@/lib/opportunity-editorial";

const clip = (value: string, limit: number) => {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  return `${text.slice(0, limit - 1).replace(/[\s,;:.-]+\S*$/, "")}…`;
};
const place = (code: string) => (!code || code === "XX" ? "" : countryName(code));

/** Search snippets are written for the actual opportunity type, not forced into scholarship language. */
export function opportunityTitle(o: Opportunity): string {
  const profile = editorialProfile(o);
  const name = o.shortTitle || o.title;
  const location = place(o.country);
  const kind = profile.singular;
  const funding = o.verification?.funding?.status === "confirmed" && o.funding === "full" && !/fully funded/i.test(name)
    ? "Fully funded "
    : "";
  const audience = audienceOf(o).replace(/^for\s+/i, "");
  const archived = o.archived ? "Archived: " : "";
  const parts = [`${archived}${funding}${name}`, location ? `in ${location}` : "", kind, audience].filter(Boolean);
  return clip(parts.join(" · "), 70);
}

export function opportunityDescription(o: Opportunity): string {
  const profile = editorialProfile(o);
  const audience = audienceOf(o).replace(/^for\s+/i, "");
  const deadline = o.deadline
    ? `${o.archived ? "This cycle closed" : "Deadline"} ${formatDate(o.deadline, { day: "numeric", month: "long", year: "numeric" })}.`
    : "Check the current application window with the provider.";
  const funding = o.verification?.funding?.status === "confirmed" && o.amountText?.trim()
    ? `${o.amountText.trim()}.`
    : "Funding or benefits: see the provider’s published terms.";
  const eligibility = o.eligibility.note || `For ${audience}.`;
  const status = o.archived ? "Historical cycle retained for reference." : "Eligibility, requirements and official application details.";
  return clip(`${profile.singular[0].toUpperCase() + profile.singular.slice(1)} from ${o.provider}. ${funding} ${eligibility} ${deadline} ${status}`, 158);
}

export function opportunityMetadata(o: Opportunity, path: string): Metadata {
  if (o.trust === "warning") return {
    title: `Warning: possible scam — ${o.shortTitle}`,
    description: "Scam Shield flagged this listing. Do not pay or share bank details.",
    robots: { index: false, follow: true },
  };
  const title = opportunityTitle(o);
  const description = opportunityDescription(o);
  const keywords = opportunitySearchTerms(o);
  return {
    title,
    description,
    keywords,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** Backwards-compatible export; all opportunity types now use the same fact-led editorial rules. */
export const scholarshipMetadata = opportunityMetadata;
export const scholarshipTitle = opportunityTitle;
export const scholarshipDescription = opportunityDescription;

export function scholarshipIntentMetadata(o: Opportunity, path: string): Metadata {
  return opportunityMetadata(o, path);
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
