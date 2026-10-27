import { countryName, type CardOpportunity as Opportunity } from "@/data";
import { verificationState, verificationSummary } from "./verification";
import type { EligibilityResult, EligibilityRule, EligibilityState } from "./types";
import type { IntelProfile } from "./profile";

/**
 * Can this person apply? Each rule is judged separately from the listing and explicit profile facts.
 * Study country is never used as citizenship/residence evidence.
 */
const LEVEL_NAME: Record<string, string> = { secondary: "secondary school", undergraduate: "undergraduate", postgraduate: "postgraduate" };

export function countryRule(o: Opportunity, p: IntelProfile): EligibilityRule {
  const eligible = o.eligibility.countries;
  if (eligible === "any") return { dimension: "country", state: "eligible", reason: "Open to applicants from any country", source: "official-source" };
  if (!Array.isArray(eligible) || eligible.length === 0) return { dimension: "country", state: "cannot-tell", reason: "The official page doesn’t list eligible applicant countries", source: "official-source" };

  // New production profiles always provide applicantCountries (including an explicit empty array).
  // The legacy country fallback is used only by older internal fixtures/callers that omit the new
  // property entirely; it cannot turn study country/IP into eligibility on the production path.
  const applicantCountries = p.applicantCountries === undefined ? (p.country ? [p.country] : []) : p.applicantCountries;
  if (!applicantCountries.length) {
    return {
      dimension: "country",
      state: "cannot-tell",
      reason: "We need one more detail: add the citizenship or legal residence this opportunity should use for eligibility.",
      source: "your-profile",
    };
  }

  const matched = applicantCountries.filter((country) => eligible.includes(country));
  const supplied = applicantCountries.map(countryName).join(", ");
  return matched.length
    ? {
        dimension: "country",
        state: "eligible",
        reason: `The applicant context you provided (${supplied}) appears in this opportunity’s eligible-country list`,
        source: "official-source",
      }
    : {
        dimension: "country",
        state: "not-eligible",
        reason: `The applicant context you provided (${supplied}) is not in this opportunity’s eligible-country list`,
        source: "official-source",
      };
}

export function levelRule(o: Opportunity, p: IntelProfile): EligibilityRule {
  if (!o.levels?.length) return { dimension: "level", state: "cannot-tell", reason: "The official page doesn’t state a study level", source: "official-source" };
  if (!p.level) return { dimension: "level", state: "cannot-tell", reason: "Add your level of study to check eligibility", source: "your-profile" };
  return o.levels.includes(p.level)
    ? { dimension: "level", state: "eligible", reason: `Open to ${LEVEL_NAME[p.level]} applicants like you`, source: "official-source" }
    : { dimension: "level", state: "not-eligible", reason: `For ${o.levels.map((l) => LEVEL_NAME[l]).join(" or ")} applicants, not ${LEVEL_NAME[p.level]}`, source: "official-source" };
}

export function cgpaRule(o: Opportunity, p: IntelProfile): EligibilityRule | null {
  const min = o.minCgpa;
  if (!min) return null;
  if (!p.cgpa) return { dimension: "cgpa", state: "cannot-tell", reason: `Needs a CGPA of at least ${min.value} / ${min.scale}.0; add yours to check`, source: "your-profile" };
  if (p.cgpa.scale !== min.scale) return { dimension: "cgpa", state: "cannot-tell", reason: `Needs ${min.value} on a ${min.scale}.0 scale; yours is on a ${p.cgpa.scale}.0 scale, so check the official conversion`, source: "official-source" };
  return p.cgpa.value >= min.value
    ? { dimension: "cgpa", state: "eligible", reason: `Your CGPA ${p.cgpa.value.toFixed(2)} meets the minimum ${min.value}`, source: "official-source" }
    : { dimension: "cgpa", state: "not-eligible", reason: `Needs at least ${min.value}; your CGPA is ${p.cgpa.value.toFixed(2)}`, source: "official-source" };
}

function legacyDecision(rules: EligibilityRule[]): EligibilityResult {
  const has = (s: EligibilityState) => rules.some((r) => r.state === s);
  const profileMissing = rules.some((r) => r.state === "cannot-tell" && r.source === "your-profile");
  const coreUnknown = rules.some((r) => (r.dimension === "country" || r.dimension === "level") && r.state === "cannot-tell");
  let state: EligibilityState;
  if (has("not-eligible")) state = "not-eligible";
  else if (coreUnknown) state = "cannot-tell";
  else if (has("cannot-tell") || has("likely")) state = "likely";
  else state = "eligible";
  const confidence = state === "not-eligible" || state === "eligible" ? "high" : coreUnknown ? "low" : "medium";
  return { state, rules, confidence, basis: profileMissing ? "profile-missing" : state === "eligible" || state === "not-eligible" ? "confirmed" : "listing-review" };
}

export function assessEligibility(o: Opportunity, p: IntelProfile, today?: string): EligibilityResult {
  const rules: EligibilityRule[] = [countryRule(o, p), levelRule(o, p)];
  const cg = cgpaRule(o, p);
  if (cg) rules.push(cg);
  if (o.eligibility.note?.trim()) rules.push({ dimension: "conditions", state: "likely", reason: `Extra conditions on the official page: ${o.eligibility.note.trim()}`, source: "official-source" });
  return decideEligibility(o, rules, today);
}

/** Shared evidence-gated eligibility decision. */
export function decideEligibility(o: Opportunity, rules: EligibilityRule[], today?: string, opts: { decisiveMismatch?: boolean } = {}): EligibilityResult {
  const legacy = legacyDecision(rules);
  if (!today) return legacy;

  const profileMissing = rules.some((r) => r.state === "cannot-tell" && r.source === "your-profile");
  const listingUnknown = rules.some((r) => r.state === "cannot-tell" && r.source !== "your-profile");
  const unevaluatedConditions = rules.some((r) => r.dimension === "conditions" && r.state === "likely");
  const rawMismatch = rules.some((r) => r.state === "not-eligible");
  const eligibilityField = verificationSummary(o, today).find((f) => f.field === "eligibility");
  const evidenceState = eligibilityField ? verificationState(eligibilityField) : "unknown";

  if (opts.decisiveMismatch && rawMismatch && o.trust !== "warning" && evidenceState === "verified") return { state: "not-eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
  if (profileMissing) return { state: "cannot-tell", rules, confidence: "low", basis: "profile-missing", evidenceState };
  if (o.trust === "warning") return { state: "likely", rules, confidence: "low", basis: "listing-review", evidenceState };
  if (listingUnknown || unevaluatedConditions || evidenceState !== "verified") {
    return { state: "likely", rules, confidence: evidenceState === "verified" ? "medium" : "low", basis: "listing-review", evidenceState };
  }
  if (rawMismatch) return { state: "not-eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
  return { state: "eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
}
