import { countryName, type Opportunity, type Requirement } from "@/data";
import { dayMonth } from "@/components/home/derive";
import { kindOfOpportunity } from "@/lib/search/taxonomy";

export interface ArticleContent {
  full: boolean;
  headline: string;
  dek: string;
  kicker: string;
  whoFor: string[];
  whatYouGet: string;
  pullQuote?: string;
  howToApply: string[];
  timeline: Array<{ label: string; value: string; key?: boolean }>;
  tips?: string;
  insight?: { commonMistake: string; typicalTimeline: string };
  editor?: string;
  editorRole?: string;
  /** Written by the automatic collector from the official page (no human review). */
  automated?: boolean;
  reviewedOn?: string;
  readMinutes: number;
  toc: Array<{ id: string; label: string }>;
}

const LEVEL: Record<string, string> = { secondary: "Secondary", undergraduate: "Undergraduate", postgraduate: "Postgraduate" };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const KIND: Record<string, string> = { scholarship: "scholarship", bursary: "bursary", award: "award", fellowship: "fellowship", grant: "grant", competition: "competition", internship: "internship", graduate_programme: "graduate programme", traineeship: "traineeship", apprenticeship: "apprenticeship", job: "role", accelerator: "accelerator", research_opportunity: "research opportunity", research: "research opportunity", exchange: "exchange programme", training: "training programme", conference: "conference", other: "opportunity" };

export function placeOf(o: Opportunity): string {
  return o.country === "XX" ? "Online" : countryName(o.country);
}

export function kickerOf(o: Opportunity): string {
  return `${placeOf(o)} · ${o.levels.map((l) => LEVEL[l] ?? l).join(" / ")}`;
}

/** Short requirement label with its inline minimum, e.g. "CGPA result slip (min. 3.5 / 5.0)". */
export function requirementShort(r: Requirement): string {
  if (r.min?.cgpa) return `${r.label} (min. ${r.min.cgpa} / ${r.min.scale ?? 5}.0)`;
  return r.label;
}

/**
 * Full editorial article when one exists; otherwise a shorter "listing" version of
 * the same template built only from the opportunity's own fields (no invented copy).
 */
export function articleContent(o: Opportunity): ArticleContent {
  const a = o.article;
  const deadline = `${dayMonth(o.deadline)}${o.deadlineNote ? `, ${o.deadlineNote}` : ""}`;
  if (a) {
    const timeline = a.timeline ?? [
      ...(o.opens ? [{ label: "Opens", value: dayMonth(o.opens) }] : []),
      { label: "Closes", value: dayMonth(o.deadline) },
    ];
    return {
      full: true,
      headline: a.headline,
      dek: a.dek,
      kicker: a.kicker,
      whoFor: a.whoFor,
      whatYouGet: a.whatYouGet,
      pullQuote: a.pullQuote,
      howToApply: a.howToApply.filter((step) => !/review current eligibility, funding and deadline on the official programme page|submit through the official application route before the deadline|confirm the current award and academic requirements on the official scholarship page|prepare the documents requested by the provider|submit through the official provider.s application channel before the deadline/i.test(step)),
      timeline: timeline.map((t) => ({ ...t, key: t.label === "Closes" })),
      tips: a.tips,
      insight: a.insight,
      editor: a.editor,
      editorRole: a.editorRole,
      automated: a.authorship === "automated",
      reviewedOn: a.reviewedOn,
      readMinutes: a.readMinutes,
      toc: toc(true, Boolean(a.tips), true),
    };
  }

  const kind = kindOfOpportunity(o);
  const kindLabel = KIND[kind] ?? "opportunity";
  const who: string[] = [];
  who.push(`${o.levels.map((l) => LEVEL[l] ?? l).join(" or ")} applicants`);
  who.push(o.fields.includes("any") ? "Any field of study" : `Applicants in ${o.fields.map(cap).join(", ").toLowerCase()}`);
  if (o.eligibility.countries === "any") who.push("Open to applicants from any country");
  else who.push(`Open to applicants from ${o.eligibility.countries.map(countryName).join(", ")}`);
  if (o.minCgpa) who.push(`CGPA of ${o.minCgpa.value} or above on a ${o.minCgpa.scale}.0 scale`);
  if (o.eligibility.note) who.push(cap(o.eligibility.note));

  const timeline = [...(o.opens ? [{ label: "Opens", value: dayMonth(o.opens) }] : []), { label: "Closes", value: dayMonth(o.deadline), key: true }];

  return {
    full: false,
    headline: o.title,
    dek: o.summary,
    kicker: kickerOf(o),
    whoFor: who,
    whatYouGet: o.amountText ? (/[.!]$/.test(o.amountText) ? o.amountText : `${o.amountText}.`) : "The current provider record does not state a confirmed funding amount or complete benefit package. Check the official terms.",
    howToApply: [
      `Read the current ${kindLabel} rules and eligibility conditions on the official provider page.`,
      o.requirements.length ? "Prepare the documents and evidence listed above, checking the provider’s required format." : "Check the official page for the documents and evidence required.",
      `Submit through the provider’s official channel before ${deadline}.`,
    ],
    timeline,
    readMinutes: 2,
    toc: toc(false, false, true),
  };
}

function toc(full: boolean, tips: boolean, timeline: boolean) {
  return [
    { id: "who", label: "Who it’s for" },
    { id: "get", label: "What you get" },
    { id: "requirements", label: "Requirements" },
    { id: "apply", label: "How to apply" },
    ...(timeline ? [{ id: "timeline", label: "Timeline" }] : []),
    ...(full && tips ? [{ id: "tips", label: "Tips" }] : []),
  ];
}
