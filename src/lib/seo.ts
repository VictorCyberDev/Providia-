import type { Metadata } from "next";
import { countryName, type Opportunity } from "@/data";
import { audienceOf } from "@/data/global";
import { formatDate } from "@/lib/format";
import type { Guide } from "@/content/guides";
import { kindOfOpportunity } from "@/lib/search";

const THE = new Set(["GB", "US", "NL", "AE", "PH", "CZ", "DO", "BS", "GM"]);
const place = (code: string) => (!code || code === "XX" ? "" : `${THE.has(code) ? "the " : ""}${countryName(code)}`);
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:.-]+\S*$/, "")}…`);

const TITLE_INTENT: Record<string, string> = { competition: "entry rules and how to enter", conference: "eligibility and registration", job: "requirements and how to apply", accelerator: "eligibility and how to apply", research_opportunity: "eligibility and application details", fellowship: "eligibility and how to apply", grant: "eligibility and how to apply" };
const ACTION_LABEL: Record<string, string> = { competition: "how to enter", conference: "registration", job: "how to apply", accelerator: "how to apply" };

const KIND_LABEL: Record<string, string> = {
  scholarship: "scholarship", bursary: "bursary", award: "award",
  fellowship: "fellowship", grant: "grant", competition: "competition",
  internship: "internship", graduate_programme: "graduate programme",
  traineeship: "traineeship", apprenticeship: "apprenticeship", job: "job",
  accelerator: "accelerator", research_opportunity: "research opportunity",
  exchange: "exchange programme", training: "training programme",
  conference: "conference", other: "opportunity",
};

const clean = (value: string) => value.replace(/\s+/g, " ").trim();
const yearOf = (o: Opportunity) => /^\d{4}/.test(o.deadline) ? o.deadline.slice(0, 4) : "";

export function opportunitySearchQueries(o: Opportunity): string[] {
  const name = clean(o.shortTitle || o.title);
  const kind = KIND_LABEL[kindOfOpportunity(o)] ?? "opportunity";
  const provider = clean(o.provider);
  const year = yearOf(o);
  const country = place(o.country);
  const audience = clean(audienceOf(o)).toLowerCase();
  const fields = o.fields.includes("any") ? [] : o.fields.slice(0, 2).map((field) => field.replace(/_/g, " "));
  return [...new Set([
    name,
    [name, year].filter(Boolean).join(" "),
    [provider, kind, year].filter(Boolean).join(" "),
    `${name} eligibility`,
    `${name} deadline`,
    `${name} ${ACTION_LABEL[kindOfOpportunity(o)] ?? "how to apply"}`,
    [name, country].filter(Boolean).join(" "),
    [kind, country, audience].filter(Boolean).join(" "),
    fields.length ? [name, ...fields].join(" ") : "",
  ].map(clean).filter(Boolean))].slice(0, 8);
}

export function opportunityTitle(o: Opportunity): string {
  const name = clean(o.shortTitle || o.title);
  const kind = KIND_LABEL[kindOfOpportunity(o)] ?? "opportunity";
  const year = yearOf(o);
  const hasKind = name.toLowerCase().includes(kind.toLowerCase());
  const subject = hasKind ? name : `${name} ${kind}`;
  const intent = TITLE_INTENT[kindOfOpportunity(o)] ?? "eligibility and how to apply";
  return clip(`${subject}${year && !name.includes(year) ? ` ${year}` : ""} — ${intent}`, 72);
}

export function opportunityDescription(o: Opportunity): string {
  const name = clean(o.shortTitle || o.title);
  const kind = KIND_LABEL[kindOfOpportunity(o)] ?? "opportunity";
  const provider = clean(o.provider);
  const deadline = o.deadline ? formatDate(o.deadline, { day: "numeric", month: "short", year: "numeric" }) : "";
  const country = place(o.country);
  const confirmedFunding = o.verification?.funding?.status === "confirmed" && clean(o.amountText);
  const lead = clip(clean(o.article?.dek || o.summary), 52);
  const audience = clean(o.eligibility.note || audienceOf(o));
  const action = kindOfOpportunity(o) === "competition"
    ? "Read the official entry rules."
    : kindOfOpportunity(o) === "conference"
      ? "Check the official registration instructions."
      : "Read the provider’s official application rules.";
  const parts = [
    `${name} ${kind}.`,
    provider ? `Provider: ${provider}.` : "",
    country ? `Location: ${country}.` : "",
    audience ? `Eligibility: ${audience}.` : "",
    confirmedFunding ? `Award: ${confirmedFunding}.` : "",
    deadline ? `Deadline: ${deadline}.` : "",
    lead,
    action,
  ].filter(Boolean);
  return clip(parts.join(" ").replace(/\s+/g, " "), 158);
}

/** Compatibility exports retained for older editorial and guide call sites. */
export const scholarshipTitle = opportunityTitle;
export const scholarshipDescription = opportunityDescription;

export function opportunityMetadata(o: Opportunity, path: string): Metadata {
  if (o.trust === "warning") {
    return { title: `Warning: likely scam — ${o.shortTitle}`, description: "Scam Shield flagged this listing. Do not pay or share bank details.", robots: { index: false, follow: true } };
  }
  const title = opportunityTitle(o);
  const description = opportunityDescription(o);
  const keywords = opportunitySearchQueries(o);
  return {
    title,
    description,
    keywords,
    alternates: { canonical: path },
    openGraph: { type: "article", title, description, url: path },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const scholarshipMetadata = opportunityMetadata;
export const scholarshipIntentMetadata = opportunityMetadata;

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
