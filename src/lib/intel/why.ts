import type { MatchV2, Reason, WhyResult } from "./types";

/**
 * "Why am I seeing this?" Built only from the structured match factors and eligibility rules (never from AI text):
 * factors you meet are strengths; mismatches and extra official conditions are concerns; unknowns are things to add or check.
 */
export function explainMatch(m: MatchV2): WhyResult {
  const strengths: Reason[] = [];
  const concerns: Reason[] = [];
  const unknowns: Reason[] = [];
  const seen = new Set<string>();
  const add = (list: Reason[], r: Reason) => {
    if (seen.has(r.text)) return;
    seen.add(r.text);
    list.push(r);
  };

  for (const f of m.factors) {
    const r = { text: f.reason, source: f.source };
    if (f.value === "match") add(strengths, r);
    else if (f.value === "mismatch" || f.value === "partial") add(concerns, r);
    else add(unknowns, r);
  }
  // Eligibility rules that aren't match factors (extra conditions on the official page).
  for (const rule of m.eligibility.rules) {
    const r = { text: rule.reason, source: rule.source };
    if (rule.state === "likely") add(concerns, r);
    else if (rule.state === "not-eligible") add(concerns, r);
    else if (rule.state === "cannot-tell") add(unknowns, r);
  }
  return { strengths, concerns, unknowns };
}
