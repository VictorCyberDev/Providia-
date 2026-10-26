/**
 * Referral funnel definitions (M23). Explicit, deterministic and mirrored in migration 0075 (referral_evaluate); tests assert
 * the vocabulary here equals the SQL check constraint, so the two cannot drift apart.
 *
 * ACTIVATION  An account referred through a link is activated when ALL of:
 *   1. its email is confirmed,
 *   2. at least ACTIVATION_MIN_BEHAVIOURS distinct meaningful behaviours have been observed,
 *   3. it is at least ACTIVATION_MIN_AGE_HOURS old (a script cannot manufacture an activation in one sitting),
 *   4. it is not held or rejected by the anti-abuse rules.
 *
 * MEANINGFUL BEHAVIOUR  What a person who got value from the product has done, read from the member's own synced state:
 *   profile_completed   country and study level are set
 *   saved_opportunity   at least one saved opportunity
 *   learning_started    enrolled in at least one course
 *   application_started an application in progress, submitted or decided
 *
 * OUTCOME  Downstream results, recorded ONLY when the member's own settings have anonymous-improvement consent on, and only
 *   ever reported in aggregate:
 *   application_submitted  an application reached "submitted" or "decision"
 *   course_completed       a course completion verified by the learning engine
 *
 * REWARD  Granted only inside the activation step, when the referrer's number of ACTIVATED referrals reaches the private goal.
 *   An email confirmation, a sign-up or a link click never rewards anyone.
 */
export const BEHAVIOURS = ["profile_completed", "saved_opportunity", "learning_started", "application_started"] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];
export const OUTCOMES = ["application_submitted", "course_completed"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const FUNNEL_KINDS = ["signup", "email_confirmed", "behaviour", "activated", "outcome", "held", "released", "rejected"] as const;
export type FunnelKind = (typeof FUNNEL_KINDS)[number];

export const ACTIVATION_MIN_BEHAVIOURS = 2;
export const ACTIVATION_MIN_AGE_HOURS = 24;

export type AttributionStatus = "pending" | "held" | "activated" | "rejected";

export interface ActivationFacts {
  emailConfirmed: boolean;
  profileCompleted: boolean;
  savedOpportunities: number;
  coursesEnrolled: number;
  applications: Array<{ status: string }>;
  signedUpAt: Date;
  now: Date;
  status: AttributionStatus;
}

export const observedBehaviours = (f: Pick<ActivationFacts, "profileCompleted" | "savedOpportunities" | "coursesEnrolled" | "applications">): Behaviour[] => {
  const out: Behaviour[] = [];
  if (f.profileCompleted) out.push("profile_completed");
  if (f.savedOpportunities >= 1) out.push("saved_opportunity");
  if (f.applications.some((a) => a.status === "in-progress" || a.status === "submitted" || a.status === "decision")) out.push("application_started");
  if (f.coursesEnrolled >= 1) out.push("learning_started");
  return out;
};

export interface ActivationDecision {
  activate: boolean;
  behaviours: Behaviour[];
  /** Why not, in the order the rules are checked. Empty when activating. */
  blockedBy: Array<"not_pending" | "email_unconfirmed" | "too_few_behaviours" | "too_young">;
}

export function evaluateActivation(f: ActivationFacts, minAgeHours = ACTIVATION_MIN_AGE_HOURS): ActivationDecision {
  const behaviours = observedBehaviours(f);
  const blockedBy: ActivationDecision["blockedBy"] = [];
  if (f.status !== "pending") blockedBy.push("not_pending");
  if (!f.emailConfirmed) blockedBy.push("email_unconfirmed");
  if (behaviours.length < ACTIVATION_MIN_BEHAVIOURS) blockedBy.push("too_few_behaviours");
  if (f.now.getTime() - f.signedUpAt.getTime() < minAgeHours * 3_600_000) blockedBy.push("too_young");
  return { activate: blockedBy.length === 0, behaviours, blockedBy };
}

export interface OutcomeFacts {
  status: AttributionStatus;
  consentAnonymousImprovement: boolean;
  applications: Array<{ status: string }>;
  completedCourses: number;
}
/** Outcomes: activated accounts only, consent required, unknown stays unknown (no consent = nothing recorded, not "zero"). */
export function evaluateOutcomes(f: OutcomeFacts): Outcome[] {
  if (f.status !== "activated" || !f.consentAnonymousImprovement) return [];
  const out: Outcome[] = [];
  if (f.applications.some((a) => a.status === "submitted" || a.status === "decision")) out.push("application_submitted");
  if (f.completedCourses >= 1) out.push("course_completed");
  return out;
}

/** The reward rule. `activatedCount` counts ACTIVATED referrals only. */
export function rewardDue(activatedCount: number, goal: number | null, alreadyRewarded: boolean): boolean {
  return goal !== null && goal >= 1 && activatedCount >= goal && !alreadyRewarded;
}
