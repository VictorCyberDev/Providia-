import { countryName, countryCodeFromName, countryMatchesRegion, type CardOpportunity as Opportunity } from "@/data";
import { verificationState, verificationSummary } from "./verification";
import type { EligibilityResult, EligibilityRule, EligibilityState } from "./types";
import type { IntelProfile } from "./profile";

/**
 * Can this student apply? Each rule is judged separately from the listing and the student's profile.
 * M7 evidence gating is enabled when `today` is supplied: strong Eligible / Not eligible claims then require
 * a fresh confirmed eligibility check. Missing student data remains distinct from listing evidence that needs review.
 */
const LEVEL_NAME: Record<string, string> = { secondary: "secondary school", undergraduate: "undergraduate", postgraduate: "postgraduate" };

export function countryRule(o: Opportunity, p: IntelProfile): EligibilityRule {
  const c = o.eligibility.countries;
  if (c === "any") return { dimension: "country", state: "eligible", reason: "Open to applicants from any nationality", source: "official-source" };
  const nationality = p.nationalityCountry === undefined ? p.country : p.nationalityCountry;
  if (!nationality) return { dimension: "country", state: "cannot-tell", reason: "Add your nationality or citizenship to check eligibility", source: "your-profile" };
  const note = (o.eligibility.note ?? "").toLowerCase();
  const explicit = Array.isArray(c) && c.length ? c : (o.eligibility.nationalities ?? []);
  if (explicit.length) return explicit.includes(nationality)
    ? { dimension: "country", state: "eligible", reason: `Applicants with ${countryName(nationality)} nationality are eligible`, source: "official-source" }
    : { dimension: "country", state: "not-eligible", reason: `The nationality criteria do not include ${countryName(nationality)}`, source: "official-source" };
  const allRegions = o.eligibility.regions ?? [];
  const hasResidenceLanguage = /(resident|residence|reside|domicile|live in|living in|refugee)/i.test(note);
  const explicitNationalityRegions = allRegions.filter((region) =>
    /(national|citizen|citizenship|applicant nationality)/i.test(region) && !/(resident|residence|refugee)/i.test(region),
  );
  const genericNationalityRegions = o.eligibility.scope === "region_restricted" && !hasResidenceLanguage
    ? allRegions.filter((region) => !/(resident|residence|refugee)/i.test(region))
    : [];
  const regions = [...new Set([...explicitNationalityRegions, ...genericNationalityRegions])];
  const regionalResults = regions.map((region) => countryMatchesRegion(nationality, region)).filter((value): value is boolean => value !== undefined);
  if (regionalResults.includes(true)) return { dimension: "country", state: "eligible", reason: `Applicants with ${countryName(nationality)} nationality fall within the published regional rule`, source: "official-source" };
  if (regionalResults.length && regionalResults.every((value) => value === false)) return { dimension: "country", state: "not-eligible", reason: `The nationality region rule does not include ${countryName(nationality)}`, source: "official-source" };
  const hasNationalityRule = explicit.length > 0 || regions.length > 0 || /(national|citizen|citizenship|passport|eligible countries)/i.test(note);
  const residenceOnly = o.eligibility.scope === "residency_restricted" || allRegions.some((region) => /(resident|residence|reside|domicile|live in)/i.test(region)) || /residency|resident|must live|reside in/i.test(note);
  if (!hasNationalityRule && residenceOnly) return { dimension: "country", state: "eligible", reason: "No separate nationality restriction is stated; residence is assessed independently", source: "official-source" };
  const name = countryName(nationality).toLowerCase();
  if (name && note.includes(`${name} is one of`) && note.includes("eligible countries")) return { dimension: "country", state: "eligible", reason: `The official criteria name ${countryName(nationality)} among eligible countries`, source: "official-source" };
  if (name && note.includes(`${name} is not on`) && note.includes("country list")) return { dimension: "country", state: "not-eligible", reason: `The official criteria exclude ${countryName(nationality)}`, source: "official-source" };
  return { dimension: "country", state: "cannot-tell", reason: "The official page gives a nationality restriction, but the complete eligible-country list is not recorded", source: "official-source" };
}

function residencyCountryCodes(values: string[]): string[] {
  const codes = new Set<string>();
  for (const value of values) {
    const direct = countryCodeFromName(value.trim());
    if (direct) codes.add(direct);
    const match = value.match(/(?:permanent\s+)?residents?\s+(?:of|in)\s+(.+?)(?:\s+only\b|;|\.|$)/i);
    if (match?.[1]) {
      for (const item of match[1].replace(/\s+or\s+/gi, ",").split(",")) {
        const code = countryCodeFromName(item.trim());
        if (code) codes.add(code);
      }
    }
  }
  return [...codes];
}

export function residencyRule(o: Opportunity, p: IntelProfile): EligibilityRule | null {
  const values = o.eligibility.residencies ?? [];
  const note = (o.eligibility.note ?? "").toLowerCase();
  const allRegions = o.eligibility.regions ?? [];
  const hasResidenceLanguage = /(resident|residence|reside|domicile|live in|living in|refugee)/i.test(note);
  const explicitResidenceRegions = allRegions.filter((region) =>
    /(resident|residence|reside|domicile|live in|living in)/i.test(region),
  );
  const genericResidenceRegions = hasResidenceLanguage
    ? allRegions.filter((region) => !/(national|citizen)/i.test(region))
    : [];
  const residenceRegions = [...new Set([...explicitResidenceRegions, ...genericResidenceRegions])];
  const required = values.length > 0 || o.eligibility.scope === "residency_restricted" || residenceRegions.length > 0 || /residency|resident|must live|reside in/i.test(note);
  if (!required) return null;
  const residence = p.residenceCountry ?? p.country;
  if (!residence) return { dimension: "residency", state: "cannot-tell", reason: "Add your country of residence to check residency requirements", source: "your-profile" };
  const explicit = residencyCountryCodes(values);
  if (explicit.length) return explicit.includes(residence)
    ? { dimension: "residency", state: "eligible", reason: `Your residence in ${countryName(residence)} meets the published residency rule`, source: "official-source" }
    : { dimension: "residency", state: "not-eligible", reason: `The residency rule does not include ${countryName(residence)}`, source: "official-source" };
  const regionalResults = residenceRegions.map((region) => countryMatchesRegion(residence, region)).filter((value): value is boolean => value !== undefined);
  if (regionalResults.includes(true)) return { dimension: "residency", state: "eligible", reason: `Your residence in ${countryName(residence)} falls within the published regional rule`, source: "official-source" };
  if (regionalResults.length && regionalResults.every((value) => value === false)) {
    const alternativeRoute = /(or recognized refugee|or refugee|citizen and resident or)/i.test(note);
    if (!alternativeRoute) return { dimension: "residency", state: "not-eligible", reason: `The residency region rule does not include ${countryName(residence)}`, source: "official-source" };
  }
  return { dimension: "residency", state: "cannot-tell", reason: "The official call includes a residence condition, but its full country list or alternative routes are not recorded", source: "official-source" };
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
  const coreUnknown = rules.some((r) => (r.dimension === "country" || r.dimension === "residency" || r.dimension === "level") && r.state === "cannot-tell");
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
  const residency = residencyRule(o, p);
  if (residency) rules.push(residency);
  const cg = cgpaRule(o, p);
  if (cg) rules.push(cg);
  if (o.eligibility.note?.trim()) rules.push({ dimension: "conditions", state: "likely", reason: `Extra conditions on the official page: ${o.eligibility.note.trim()}`, source: "official-source" });
  return decideEligibility(o, rules, today);
}

/**
 * The M7 decision over a set of rules. Exported so a feature that adds more rules (career hard requirements, M16) reuses
 * the same tri-state logic and the same evidence gating instead of copying it. Behaviour for the base rules is unchanged.
 */
export function decideEligibility(o: Opportunity, rules: EligibilityRule[], today?: string, opts: { decisiveMismatch?: boolean } = {}): EligibilityResult {
  const legacy = legacyDecision(rules);
  if (!today) return legacy;

  const profileMissing = rules.some((r) => r.state === "cannot-tell" && r.source === "your-profile");
  const listingUnknown = rules.some((r) => r.state === "cannot-tell" && r.source !== "your-profile");
  const unevaluatedConditions = rules.some((r) => r.dimension === "conditions" && r.state === "likely");
  const rawMismatch = rules.some((r) => r.state === "not-eligible");
  const eligibilityField = verificationSummary(o, today).find((f) => f.field === "eligibility");
  const evidenceState = eligibilityField ? verificationState(eligibilityField) : "unknown";

  // Opt-in (career hard requirements): one stated mismatch, backed by verified eligibility evidence, is decisive even while other
  // facts are still unknown. M7's own callers keep the default, where unknowns are reviewed first.
  if (opts.decisiveMismatch && rawMismatch && o.trust !== "warning" && evidenceState === "verified") return { state: "not-eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
  if (profileMissing) return { state: "cannot-tell", rules, confidence: "low", basis: "profile-missing", evidenceState };
  if (o.trust === "warning") return { state: "likely", rules, confidence: "low", basis: "listing-review", evidenceState };
  if (listingUnknown || unevaluatedConditions || evidenceState !== "verified") {
    return { state: "likely", rules, confidence: evidenceState === "verified" ? "medium" : "low", basis: "listing-review", evidenceState };
  }
  if (rawMismatch) return { state: "not-eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
  return { state: "eligible", rules, confidence: "high", basis: "confirmed", evidenceState };
}
