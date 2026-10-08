import { countryName, type Opportunity } from "@/data";
import type { EligibilityResult, EligibilityRule, EligibilityState } from "./types";
import type { IntelProfile } from "./profile";

/**
 * Can this student apply? Each rule is judged separately from the official listing and the student's profile.
 * "not-eligible" needs evidence (a rule the profile clearly fails); missing information is "cannot-tell".
 */
const LEVEL_NAME: Record<string, string> = { secondary: "secondary school", undergraduate: "undergraduate", postgraduate: "postgraduate" };

export function countryRule(o: Opportunity, p: IntelProfile): EligibilityRule {
  const c = o.eligibility.countries;
  if (c === "any") return { dimension: "country", state: "eligible", reason: "Open to applicants from any country", source: "official-source" };
  if (!Array.isArray(c) || c.length === 0) return { dimension: "country", state: "cannot-tell", reason: "The official page doesn’t list eligible countries", source: "official-source" };
  if (!p.country) return { dimension: "country", state: "cannot-tell", reason: "Add your country to check eligibility", source: "your-profile" };
  return c.includes(p.country)
    ? { dimension: "country", state: "eligible", reason: `Applicants from ${countryName(p.country)} are eligible`, source: "official-source" }
    : { dimension: "country", state: "not-eligible", reason: `Not open to applicants from ${countryName(p.country)}`, source: "official-source" };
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

export function assessEligibility(o: Opportunity, p: IntelProfile): EligibilityResult {
  const rules: EligibilityRule[] = [countryRule(o, p), levelRule(o, p)];
  const cg = cgpaRule(o, p);
  if (cg) rules.push(cg);
  if (o.eligibility.note?.trim()) rules.push({ dimension: "conditions", state: "likely", reason: `Extra conditions on the official page: ${o.eligibility.note.trim()}`, source: "official-source" });

  const has = (s: EligibilityState) => rules.some((r) => r.state === s);
  const coreUnknown = rules.some((r) => (r.dimension === "country" || r.dimension === "level") && r.state === "cannot-tell");
  let state: EligibilityState;
  if (has("not-eligible")) state = "not-eligible";
  else if (coreUnknown) state = "cannot-tell";
  else if (has("cannot-tell") || has("likely")) state = "likely";
  else state = "eligible";
  const confidence = state === "not-eligible" || state === "eligible" ? "high" : coreUnknown ? "low" : "medium";
  return { state, rules, confidence };
}
