import { countryName, type CardOpportunity as Opportunity } from "@/data";
import { CREDIT, MATCH_CONFIDENCE, MATCH_WEIGHTS, MIN_COVERAGE, type MatchFactorKey } from "./config";
import { assessEligibility } from "./eligibility";
import type { EligibilityRule, FactorValue, FitBand, FitResult, MatchConfidence, MatchFactor, MatchV2, Source } from "./types";
import type { IntelProfile } from "./profile";

/**
 * Providia Match v2 remains a deterministic compatibility estimate, never a probability of selection.
 * M7 exposes preference-only `fit` separately from evidence-aware eligibility and uses qualitative fit labels in UI.
 */
const TYPE_NAME: Record<string, string> = {
  scholarship: "scholarships",
  fellowship: "fellowships",
  internship: "internships",
  competition: "competitions",
  research: "research opportunities",
  graduate_program: "graduate programmes",
  grant: "grants",
};
const FIELD_NAME: Record<string, string> = { engineering: "engineering", medicine: "medicine", law: "law", business: "business", science: "science", computing: "computing", arts: "the arts" };

function factor(key: MatchFactorKey, label: string, value: FactorValue, reason: string, source: Source): MatchFactor {
  const weight = MATCH_WEIGHTS[key];
  return { key, label, value, weight, contribution: value === "unknown" ? 0 : weight * CREDIT[value], reason, source };
}

const fromRule = (r: EligibilityRule): FactorValue => (r.state === "eligible" ? "match" : r.state === "not-eligible" ? "mismatch" : r.state === "likely" ? "partial" : "unknown");

export function fieldFactor(o: Opportunity, p: IntelProfile): MatchFactor {
  if (o.fields.includes("any")) return factor("field", "Field", "match", "Open to every field of study", "official-source");
  const mine = p.fields.length ? p.fields : [];
  if (!mine.length) return factor("field", "Field", "unknown", "Add your field of study to compare", "your-profile");
  const overlap = o.fields.filter((f) => mine.includes(f));
  return overlap.length
    ? factor("field", "Field", "match", `Your field (${overlap.map((f) => FIELD_NAME[f] ?? f).join(", ")}) is one of the listed fields`, "official-source")
    : factor("field", "Field", "mismatch", `The listing is for ${o.fields.map((f) => FIELD_NAME[f] ?? f).join(", ")}; your field isn’t listed`, "official-source");
}

export function goalFactor(o: Opportunity, p: IntelProfile): MatchFactor | null {
  if (!p.goals.length) return null;
  if (!o.type || o.type === "other") return factor("goal", "Your goals", "unknown", "This listing’s type isn’t stated on the official page", "official-source");
  return p.goals.includes(o.type)
    ? factor("goal", "Your goals", "match", `You’re looking for ${TYPE_NAME[o.type] ?? o.type}`, "your-profile")
    : factor("goal", "Your goals", "mismatch", `It’s one of the ${TYPE_NAME[o.type] ?? o.type}, which isn’t in your goals`, "your-profile");
}

export function fundingFactor(o: Opportunity, p: IntelProfile): MatchFactor | null {
  if (!p.constraints.fullFundingOnly) return null;
  return o.funding === "full"
    ? factor("funding", "Funding", "match", "Fully funded, as you prefer", "official-source")
    : factor("funding", "Funding", "mismatch", "Not fully funded, and you asked for full funding only", "official-source");
}

export function destinationFactor(o: Opportunity, p: IntelProfile): MatchFactor | null {
  const want = p.constraints.destinations ?? [];
  if (!want.length) return null;
  if (!o.country || o.country === "XX") return factor("destination", "Destination", "unknown", "Online or in several countries", "official-source");
  return want.includes(o.country)
    ? factor("destination", "Destination", "match", `Held in ${countryName(o.country)}, one of your destinations`, "official-source")
    : factor("destination", "Destination", "mismatch", `Held in ${countryName(o.country)}, not one of your destinations`, "official-source");
}

function fitFromFactors(factors: MatchFactor[]): FitResult {
  const fitFactors = factors.filter((f) => f.key === "field" || f.key === "goal" || f.key === "funding" || f.key === "destination");
  const applicable = fitFactors.reduce((n, f) => n + f.weight, 0);
  const known = fitFactors.filter((f) => f.value !== "unknown");
  const knownWeight = known.reduce((n, f) => n + f.weight, 0);
  const earned = known.reduce((n, f) => n + f.contribution, 0);
  const coverage = applicable ? knownWeight / applicable : 0;
  const score = !knownWeight || coverage < MIN_COVERAGE ? null : Math.round((100 * earned) / knownWeight);
  const band: FitBand = score === null ? "unknown" : score >= 85 ? "strong" : score >= 65 ? "good" : score >= 40 ? "mixed" : "limited";
  const confidence: MatchConfidence = score === null ? "low" : coverage >= MATCH_CONFIDENCE.high ? "high" : "medium";
  return { score, band, confidence, coverage, factors: fitFactors };
}

export function assessMatch(o: Opportunity, p: IntelProfile, today?: string): MatchV2 {
  const eligibility = assessEligibility(o, p, today);
  const rule = (d: EligibilityRule["dimension"]) => eligibility.rules.find((r) => r.dimension === d);
  const country = rule("country")!;
  const level = rule("level")!;
  const cgpa = rule("cgpa");
  const factors: MatchFactor[] = [
    factor("country", "Country", fromRule(country), country.reason, country.source),
    factor("level", "Level", fromRule(level), level.reason, level.source),
    fieldFactor(o, p),
    ...(cgpa ? [factor("cgpa", "CGPA", fromRule(cgpa), cgpa.reason, cgpa.source)] : []),
    ...([goalFactor(o, p), fundingFactor(o, p), destinationFactor(o, p)].filter(Boolean) as MatchFactor[]),
  ];
  const applicable = factors.reduce((n, f) => n + f.weight, 0);
  const known = factors.filter((f) => f.value !== "unknown");
  const knownWeight = known.reduce((n, f) => n + f.weight, 0);
  const earned = known.reduce((n, f) => n + f.contribution, 0);
  const coverage = applicable ? knownWeight / applicable : 0;
  const missingProfile = factors.filter((f) => f.value === "unknown" && f.source === "your-profile").map((f) => f.label.toLowerCase());

  let score: number | null;
  if (o.trust === "warning") score = null;
  else if (eligibility.state === "not-eligible") score = 0;
  else if (coverage < MIN_COVERAGE || knownWeight === 0) score = null;
  else score = Math.round((100 * earned) / knownWeight);
  const confidence: MatchConfidence =
    score === null ? "low" : coverage >= MATCH_CONFIDENCE.high && eligibility.confidence === "high" ? "high" : coverage >= MIN_COVERAGE ? "medium" : "low";
  return { score, confidence, eligibility, factors, fit: fitFromFactors(factors), coverage, missingProfile };
}

/** Legacy internal sort helper. M7 private product ranking uses priority.ts instead. */
export function matchRank(m: Pick<MatchV2, "score" | "eligibility">): number {
  if (m.eligibility.state === "not-eligible") return -2;
  return m.score ?? -1;
}

/** Legacy compatibility label. New M7 UI should use fitLabel(). */
export function matchLabel(m: Pick<MatchV2, "score" | "eligibility">): string {
  if (m.eligibility.state === "not-eligible") return "Not eligible";
  if (m.score === null) return "Can’t tell yet";
  return `${m.score}% match`;
}

/** Qualitative preference alignment, deliberately not a probability. */
export function fitLabel(m: Pick<MatchV2, "fit" | "eligibility">): string {
  if (m.eligibility.state === "not-eligible") return "Not eligible";
  switch (m.fit.band) {
    case "strong":
      return "Strong fit";
    case "good":
      return "Good fit";
    case "mixed":
      return "Mixed fit";
    case "limited":
      return "Limited fit";
    default:
      return "Fit needs more info";
  }
}
