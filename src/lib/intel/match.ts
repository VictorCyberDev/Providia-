import { countryName, type Opportunity } from "@/data";
import { CREDIT, MATCH_CONFIDENCE, MATCH_WEIGHTS, MIN_COVERAGE, type MatchFactorKey } from "./config";
import { assessEligibility } from "./eligibility";
import type { EligibilityRule, FactorValue, MatchConfidence, MatchFactor, MatchV2, Source } from "./types";
import type { IntelProfile } from "./profile";

/**
 * Providia Match v2: a transparent profile-alignment estimate (not a probability of selection).
 * Weights and the formula live in ./config.ts. Factors that don't apply to this opportunity are left out;
 * factors that apply but are unknown lower `coverage` instead of the score.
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
    ? factor("field", "Field", "match", `Your field (${overlap.map((f) => FIELD_NAME[f] ?? f).join(", ")}) is one of the eligible fields`, "official-source")
    : factor("field", "Field", "mismatch", `For ${o.fields.map((f) => FIELD_NAME[f] ?? f).join(", ")}; your field isn’t listed`, "official-source");
}

export function goalFactor(o: Opportunity, p: IntelProfile): MatchFactor | null {
  if (!p.goals.length) return null; // no stated goals → this factor doesn't apply (not counted for or against)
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

export function assessMatch(o: Opportunity, p: IntelProfile): MatchV2 {
  const eligibility = assessEligibility(o, p);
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
  if (o.trust === "warning") score = null; // flagged listings are never scored or recommended
  else if (eligibility.state === "not-eligible") score = 0;
  else if (coverage < MIN_COVERAGE || knownWeight === 0) score = null;
  else score = Math.round((100 * earned) / knownWeight);
  const confidence: MatchConfidence =
    score === null ? "low" : coverage >= MATCH_CONFIDENCE.high && eligibility.confidence === "high" ? "high" : coverage >= MIN_COVERAGE ? "medium" : "low";
  return { score, confidence, eligibility, factors, coverage, missingProfile };
}

/** Sort key for ranked lists: estimated matches first (highest score), then "can't tell yet", then not eligible. */
export function matchRank(m: Pick<MatchV2, "score" | "eligibility">): number {
  if (m.eligibility.state === "not-eligible") return -2;
  return m.score ?? -1;
}

/** Short label for cards and lists. Never shows a number the data can't support. */
export function matchLabel(m: Pick<MatchV2, "score" | "eligibility">): string {
  if (m.eligibility.state === "not-eligible") return "Not eligible";
  if (m.score === null) return "Can’t tell yet";
  return `${m.score}% match`;
}
