/** Lifecycle segments, derived from facts we already hold. Pure. A person can be in several segments. */
export type Segment =
  | "NEW_NOT_ACTIVATED" | "ACTIVATED_NOT_RETURNED" | "SAVED_NOT_PROGRESSING" | "WATCHING_ACTIVE" | "APPLICATION_INCOMPLETE" | "HIGH_INTENT_FREE"
  | "PLUS_CLICKED_NO_CHECKOUT" | "CHECKOUT_ABANDONED" | "FORMER_PLUS" | "INACTIVE_7D" | "INACTIVE_30D" | "REFERRAL_CANDIDATE" | "AMBASSADOR_CANDIDATE";

export interface UserFacts {
  createdAt: string;
  lastActiveAt: string | null;
  activated: boolean;
  applications: { total: number; incomplete: number };
  enrollments: number;
  careerGoals: number;
  accessPlan: "plus" | "free";
  formerPlus: boolean;
  plusClicked: boolean;
  checkoutStarted: boolean;
  paid: boolean;
  activatedReferrals: number;
  marketingOptOut: boolean;
}

const DAY = 86_400_000;
export function segmentsOf(f: UserFacts, now: Date = new Date()): Segment[] {
  const out: Segment[] = [];
  const age = (now.getTime() - Date.parse(f.createdAt)) / DAY;
  const idle = f.lastActiveAt ? (now.getTime() - Date.parse(f.lastActiveAt)) / DAY : age;
  const engaged = f.applications.total > 0 || f.enrollments > 0 || f.careerGoals > 0;
  if (!f.activated && age >= 1) out.push("NEW_NOT_ACTIVATED");
  if (f.activated && idle >= 3 && idle < 30) out.push("ACTIVATED_NOT_RETURNED");
  if (f.applications.total === 0 && f.enrollments === 0 && f.careerGoals === 0 && f.activated && idle >= 2) out.push("SAVED_NOT_PROGRESSING");
  if (f.applications.incomplete > 0) out.push("APPLICATION_INCOMPLETE");
  if (engaged && idle < 7) out.push("WATCHING_ACTIVE");
  if (f.accessPlan === "free" && !f.paid && f.activated && engaged && idle < 14) out.push("HIGH_INTENT_FREE");
  if (f.plusClicked && !f.checkoutStarted && !f.paid) out.push("PLUS_CLICKED_NO_CHECKOUT");
  if (f.checkoutStarted && !f.paid) out.push("CHECKOUT_ABANDONED");
  if (f.formerPlus && f.accessPlan === "free") out.push("FORMER_PLUS");
  if (idle >= 30) out.push("INACTIVE_30D");
  else if (idle >= 7) out.push("INACTIVE_7D");
  if (f.activated && idle < 14 && f.activatedReferrals === 0 && engaged) out.push("REFERRAL_CANDIDATE");
  if (f.activatedReferrals >= 3 || (f.activated && f.applications.total >= 2 && idle < 7)) out.push("AMBASSADOR_CANDIDATE");
  return out;
}

/** May we message this person at all, and how often. Cooldown protects against repeated blasts. */
export function mayMessage(f: Pick<UserFacts, "marketingOptOut">, lastMessageAt: string | null, now: Date = new Date(), cooldownDays = 3): boolean {
  if (f.marketingOptOut) return false;
  if (!lastMessageAt) return true;
  return now.getTime() - Date.parse(lastMessageAt) >= cooldownDays * DAY;
}
