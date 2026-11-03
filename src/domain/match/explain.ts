import { resultExperience } from "../academic/terms";
import type { EducationLevel } from "../context/types";

/**
 * "Why we're showing this": a readable explanation of a match, built from the matcher's own factors. Internal scoring
 * (weights, scores, bands) is never exposed. Unknown is never "needs more info": it is a named thing to add, with a route.
 */
export interface FactorLike {
  key: string;
  label: string;
  value: "match" | "partial" | "mismatch" | "unknown";
  reason: string;
  source: "your-profile" | "official-source" | "providia";
}

export interface ExplainInput {
  eligibility: { state: "eligible" | "likely" | "not-eligible" | "cannot-tell" };
  fit: { band: "strong" | "good" | "mixed" | "limited" | "unknown" };
  factors: FactorLike[];
  score: number | null;
}

export type Headline = "Strong match" | "Promising match" | "Possible match" | "Not a fit right now";

export interface Check {
  key: string;
  label: string;
  state: "yes" | "partly" | "no" | "unknown";
  text: string;
}

export interface Explanation {
  headline: Headline;
  checks: Check[];
  /** The ONE thing that would sharpen the match, with a route that opens the right flow. */
  missing: { text: string; cta: string; route: string } | null;
  /** One sentence for "Why we're showing this". */
  why: string;
}

const LABEL: Record<string, string> = { country: "Country", level: "Education level", field: "Field", cgpa: "Academic result", goal: "Goal", funding: "Funding", destination: "Destination" };
const STATE = { match: "yes", partial: "partly", mismatch: "no", unknown: "unknown" } as const;

export interface ExplainContext {
  oppId: string;
  country: string | null | undefined;
  level: EducationLevel | "" | undefined;
}

export function explainMatch(m: ExplainInput, c: ExplainContext): Explanation {
  const exp = resultExperience(c.country, c.level);
  const checks: Check[] = m.factors
    // Unknown things about the OPPORTUNITY are not the student's to fix; only unknowns from the student's profile are shown.
    .filter((f) => f.value !== "unknown" || f.source === "your-profile")
    .map((f) => ({ key: f.key, label: f.key === "cgpa" ? exp.term === "CGPA" || exp.term === "GPA" ? exp.term : "Academic result" : (LABEL[f.key] ?? f.label), state: STATE[f.value], text: f.reason }));

  const unknownProfile = m.factors.find((f) => f.value === "unknown" && f.source === "your-profile");
  const unknownAcademic = m.factors.find((f) => f.key === "cgpa" && f.value === "unknown");
  const gap = unknownAcademic ?? unknownProfile;
  const missing = gap
    ? gap.key === "cgpa"
      ? { text: `Add your ${exp.term} to check one academic requirement.`, cta: `Add your ${exp.term}`, route: `/app/tools/cgpa?for=${encodeURIComponent(c.oppId)}` }
      : gap.key === "field"
        ? { text: "Add your course so Providia can check the field.", cta: "Add your course", route: "/onboarding" }
        : { text: `Add your ${(LABEL[gap.key] ?? gap.label).toLowerCase()} to sharpen this match.`, cta: "Add it now", route: "/app/me" }
    : null;

  let headline: Headline;
  if (m.eligibility.state === "not-eligible") headline = "Not a fit right now";
  else if (missing || m.score === null) headline = m.score !== null && m.score >= 40 || m.eligibility.state === "eligible" || m.eligibility.state === "likely" ? "Promising match" : "Possible match";
  else headline = m.score >= 80 ? "Strong match" : m.score >= 60 ? "Promising match" : "Possible match";

  const yes = checks.filter((x) => x.state === "yes").map((x) => x.label.toLowerCase());
  const why = headline === "Not a fit right now"
    ? "A requirement for this one does not match your profile."
    : yes.length
      ? `Your ${yes.slice(0, 3).join(", ").replace(/, ([^,]*)$/, " and $1")} ${yes.length === 1 ? "fits" : "fit"} what this scholarship asks for.${missing ? ` ${missing.text}` : ""}`
      : missing ? missing.text : "It is open to applicants like you.";

  return { headline, checks, missing, why };
}
