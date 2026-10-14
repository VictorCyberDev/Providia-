import type { Opportunity } from "@/data/types";
import { daysUntil } from "@/lib/format";
import { listingVerification } from "./verification";
import type { FitBand, MatchV2, PriorityBand, PriorityResult, VerificationState } from "./types";

const ELIGIBILITY_ORDER: Record<MatchV2["eligibility"]["state"], number> = {
  eligible: 0,
  likely: 1,
  "cannot-tell": 2,
  "not-eligible": 3,
};
const VERIFICATION_ORDER: Record<VerificationState, number> = {
  verified: 0,
  "recently-checked": 1,
  "needs-recheck": 2,
  unknown: 3,
  conflicting: 4,
};
const FIT_ORDER: Record<FitBand, number> = { strong: 0, good: 1, mixed: 2, limited: 3, unknown: 4 };

function deadlineOrder(days: number): number {
  if (days <= 7) return 0;
  if (days <= 14) return 1;
  if (days <= 30) return 2;
  return 3;
}

export const PRIORITY_LABEL: Record<PriorityBand, string> = {
  "focus-first": "Focus first",
  "worth-reviewing": "Worth reviewing",
  "needs-review": "Needs review",
  "need-more-information": "Need more information",
};

/**
 * M7 private priority. It accepts only the opportunity, already-computed student intelligence and current date.
 * Sponsorship, ads, Plus/payment state and engagement signals are intentionally not inputs.
 *
 * Priority uses the whole listing's core verification state (official source + deadline + eligibility), while the
 * eligibility engine separately gates strong yes/no claims on the eligibility evidence itself.
 */
export function assessPriority(o: Opportunity, match: MatchV2, today: string): PriorityResult | null {
  if (o.trust === "warning" || match.eligibility.state === "not-eligible") return null;

  const verification = listingVerification(o, today).state;
  const daysLeft = daysUntil(o.deadline, new Date(`${today}T00:00:00Z`));
  if (daysLeft < 0) return null;

  const order = [
    ELIGIBILITY_ORDER[match.eligibility.state],
    VERIFICATION_ORDER[verification],
    deadlineOrder(daysLeft),
    FIT_ORDER[match.fit.band],
    Math.max(0, daysLeft),
  ] as const;

  let band: PriorityBand;
  if (match.eligibility.state === "cannot-tell") band = "need-more-information";
  else if (match.eligibility.state === "likely" || verification !== "verified") band = "needs-review";
  else if (daysLeft <= 14 || match.fit.band === "strong" || match.fit.band === "good") band = "focus-first";
  else band = "worth-reviewing";

  const reasons: string[] = [];
  if (match.eligibility.state === "eligible") reasons.push("Eligibility is confirmed on the current checks");
  else if (match.eligibility.state === "cannot-tell") reasons.push("Add the missing profile information before relying on eligibility");
  else reasons.push("Eligibility evidence needs review before relying on a yes/no answer");

  if (verification !== "verified") reasons.push(`Listing verification is ${verification.replaceAll("-", " ")}`);
  if (match.fit.band !== "unknown") reasons.push(`${PRIORITY_FIT_TEXT[match.fit.band]} with your stated preferences`);
  if (daysLeft <= 14) reasons.push(daysLeft === 0 ? "The deadline is today" : `The deadline is in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`);

  return { band, reasons, verification, fit: match.fit.band, daysLeft, order };
}

const PRIORITY_FIT_TEXT: Record<Exclude<FitBand, "unknown">, string> = {
  strong: "Strong fit",
  good: "Good fit",
  mixed: "Mixed fit",
  limited: "Limited fit",
};

export function comparePriority(a: PriorityResult, b: PriorityResult): number {
  for (let i = 0; i < a.order.length; i += 1) {
    const diff = a.order[i]! - b.order[i]!;
    if (diff) return diff;
  }
  return 0;
}
