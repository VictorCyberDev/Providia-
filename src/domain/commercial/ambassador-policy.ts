/**
 * Ambassador commission POLICY (migration 0138, table ambassador_commission_policies). Pure.
 * A policy is a numbered, explicitly approved, immutable version. A payment is priced by the policy that was in force when it was paid,
 * and the ledger row records that version, so historical earnings stay reproducible after a policy changes.
 * No policy is seeded: until the owner approves one (with a named approver and a sign-off reference) nobody earns from it.
 */
export interface CommissionPolicy {
  version: string;
  status: "draft" | "approved" | "retired";
  directRateBps: number;
  firstPaymentOnly: boolean;
  minLevelKey: string;
  effectiveFrom: string;
}

/** The approved or retired-after-use policy in force at `at`: the latest effective_from <= at among approved and retired versions. Drafts never apply. */
export function policyInForce(policies: CommissionPolicy[], at: string): CommissionPolicy | null {
  const t = Date.parse(at);
  if (Number.isNaN(t)) return null;
  const live = policies.filter((p) => (p.status === "approved" || p.status === "retired") && Date.parse(p.effectiveFrom) <= t);
  live.sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom));
  const top = live[0];
  // A retired version stops applying to NEW payments only after its retirement; without a successor it is simply not offered. Only "approved" prices new payments.
  return top && top.status === "approved" ? top : null;
}

export type Decision = { eligible: true; rateBps: number; policyVersion: string } | { eligible: false; reason: string };

export function ambassadorCommissionDecision(i: {
  policy: CommissionPolicy | null;
  ambassadorStatus: string;
  levelRank: number;
  minLevelRank: number;
  earlierPaidPayments: number;
}): Decision {
  if (!i.policy) return { eligible: false, reason: "no_approved_policy" };
  if (i.ambassadorStatus !== "active") return { eligible: false, reason: "ambassador_not_active" };
  if (i.levelRank < i.minLevelRank) return { eligible: false, reason: "level_below_earning_threshold" };
  if (i.policy.firstPaymentOnly && i.earlierPaidPayments > 0) return { eligible: false, reason: "not_first_payment" };
  if (i.policy.directRateBps <= 0) return { eligible: false, reason: "zero_rate" };
  return { eligible: true, rateBps: i.policy.directRateBps, policyVersion: i.policy.version };
}
