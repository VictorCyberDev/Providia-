import { countryName, type Opportunity, type Requirement } from "@/data";
import { dayMonth } from "@/components/home/derive";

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
  const deadlineUnconfirmed = o.verification?.deadline?.status === "unconfirmed";
  const closing = deadlineUnconfirmed ? { label: "Deadline", value: "Check with provider" } : { label: "Closes", value: dayMonth(o.deadline) };
  const deadline = `${dayMonth(o.deadline)}${o.deadlineNote ? `, ${o.deadlineNote}` : ""}`;
  if (a) {
    const timeline = a.timeline ?? [
      ...(o.opens ? [{ label: "Opens", value: dayMonth(o.opens) }] : []),
      closing,
    ];
    return {
      full: true,
      headline: a.headline,
      dek: a.dek,
      kicker: a.kicker,
      whoFor: a.whoFor,
      whatYouGet: a.whatYouGet,
      pullQuote: a.pullQuote,
      howToApply: a.howToApply,
      timeline: timeline.map((t) => ({ ...t, key: !deadlineUnconfirmed && t.label === "Closes" })),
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

  const who: string[] = [];
  who.push(`${o.levels.map((l) => LEVEL[l] ?? l).join(" or ")} students`);
  who.push(o.fields.includes("any") ? "Any field of study" : `Studying ${o.fields.map(cap).join(", ").toLowerCase()}`);
  if (o.eligibility.countries === "any") who.push("Open to applicants from any country");
  else who.push(`Open to applicants from ${o.eligibility.countries.map(countryName).join(", ")}`);
  if (o.minCgpa) who.push(`CGPA of ${o.minCgpa.value} or above on a ${o.minCgpa.scale}.0 scale`);
  if (o.eligibility.note) who.push(cap(o.eligibility.note));

  const timeline = [...(o.opens ? [{ label: "Opens", value: dayMonth(o.opens) }] : []), { ...closing, key: !deadlineUnconfirmed }];

  return {
    full: false,
    headline: o.title,
    dek: o.summary,
    kicker: kickerOf(o),
    whoFor: who,
    whatYouGet: /[.!]$/.test(o.amountText) ? o.amountText : `${o.amountText}.`,
    howToApply: [
      "Read the full rules on the official page.",
      o.requirements.length ? "Prepare the documents listed above as PDFs." : "Check the official page for the documents you need.",
      deadlineUnconfirmed ? "Confirm the application deadline on the official portal." : `Submit on the official portal before ${deadline}.`,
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
