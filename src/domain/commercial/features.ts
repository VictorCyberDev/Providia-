import type { EntitlementSource, CommercialState } from "./entitlement";

/**
 * Central Free/Plus capability policy: what each feature does for Free, Plus and each way of holding Plus.
 * `enforced` says whether the product code currently honours the limit written here (true) or the entry is the intended policy for a
 * capability that is not metered yet (false). Nothing is promised to users from entries that are not enforced.
 * Limits are per `reset` period; null means unlimited; 0 means unavailable.
 */
export type Reset = "day" | "week" | "month" | "never";
export interface FeaturePolicy {
  key: string;
  label: string;
  free: { enabled: boolean; limit: number | null };
  plus: { enabled: boolean; limit: number | null };
  reset: Reset;
  /** Upgrade surface id used by UpgradeNudge and plus_surface_events. */
  surface: string;
  upgradeMessage: string;
  enforced: boolean;
  /** Entitlement sources that get a different limit than Plus (e.g. a referral reward may grant less than paid Plus). */
  overrides?: Partial<Record<EntitlementSource, { enabled: boolean; limit: number | null }>>;
}

const P = (key: string, label: string, free: FeaturePolicy["free"], plus: FeaturePolicy["plus"], reset: Reset, surface: string, upgradeMessage: string, enforced: boolean, overrides?: FeaturePolicy["overrides"]): FeaturePolicy => ({ key, label, free, plus, reset, surface, upgradeMessage, enforced, overrides });
const on = (limit: number | null = null) => ({ enabled: true, limit });

export const FEATURES: readonly FeaturePolicy[] = [
  // Enforced today (limits match the Free/Plus lists on the pricing page and the server checks).
  P("application.letters", "Recommendation letters", on(5), on(null), "month", "letters_limit", "You have used this month’s letters. Plus removes the monthly limit.", true),
  P("application.aiDrafts", "AI statement drafts", on(3), on(null), "month", "drafts_limit", "You have used this month’s drafts. Plus removes the limit.", true),
  P("application.interviewPractice", "Interview practice", on(1), on(null), "month", "interview_limit", "Plus gives unlimited interview practice with feedback.", true),
  P("document.review", "Statement check and CV polish", on(1), on(null), "month", "review_limit", "Plus gives unlimited statement checks and CV polishing.", true),
  P("alerts.basic", "Deadline reminders (7 and 2 days)", on(null), on(null), "never", "alerts_basic", "", true),
  P("alerts.advanced", "Extra reminders (14 and 1 day) and 8 matches a week", { enabled: false, limit: 0 }, on(8), "week", "alerts_advanced", "Plus adds earlier and later reminders and more weekly matches.", true),
  P("vault.documents", "Vault documents", on(10), on(null), "never", "vault_limit", "Your Vault is full. Plus removes the cap.", true),
  // Intended policy for capabilities that exist but are not metered by this table yet.
  P("discovery.search", "Verified discovery and search", on(null), on(null), "never", "", "", false),
  P("opportunity.match", "Matching and Your Next 3", on(null), on(null), "never", "home_more_matches", "Plus keeps ranking and watching every strong match for you.", false),
  P("opportunity.watch", "Watching opportunities for changes", on(5), on(null), "never", "watch_limit", "You reached the Free watch limit. Plus watches more opportunities and alerts you to changes.", false),
  P("readiness.basic", "Basic readiness", on(null), on(null), "never", "", "", false),
  P("readiness.advanced", "Advanced readiness and requirement analysis", { enabled: false, limit: 0 }, on(null), "never", "readiness_advanced", "Plus builds and tracks a plan for every gap.", false),
  P("career.basic", "Basic Career Intelligence", on(null), on(null), "never", "", "", false),
  P("career.deepAnalysis", "Deep career analysis and Career Twin", { enabled: false, limit: 0 }, on(null), "never", "career_gaps", "Plus builds a tracked improvement plan and recomputes it as you learn.", false),
  P("learn.courseAccess", "Courses", on(null), on(null), "never", "", "", false),
  P("learn.aiLecturer", "AI Lecturer", on(20), on(200), "day", "lecturer_limit", "Plus gives a larger daily AI Lecturer allowance.", false),
  P("learn.mastery", "Mastery assessments", on(5), on(null), "day", "mastery_limit", "Plus lifts the daily assessment limit.", false),
];

const BY_KEY = new Map(FEATURES.map((f) => [f.key, f]));
export const featureByKey = (key: string) => BY_KEY.get(key) ?? null;

export interface FeatureAccess { enabled: boolean; limit: number | null; reset: Reset; surface: string; upgradeMessage: string; via: "free" | "plus" | "override" }

/** What this person may do with a feature right now. Access comes from the commercial state; payment is not required (rewards and grants count). */
export function featureAccess(key: string, state: Pick<CommercialState, "accessPlan" | "entitlementSource" | "entitlementStatus">): FeatureAccess | null {
  const f = BY_KEY.get(key);
  if (!f) return null;
  const hasPlus = state.accessPlan === "plus" && state.entitlementStatus === "active";
  const override = hasPlus ? f.overrides?.[state.entitlementSource] : undefined;
  const rule = override ?? (hasPlus ? f.plus : f.free);
  return { enabled: rule.enabled, limit: rule.limit, reset: f.reset, surface: f.surface, upgradeMessage: f.upgradeMessage, via: override ? "override" : hasPlus ? "plus" : "free" };
}

/** True when `used` has reached a finite limit. Unlimited (null) and unavailable (disabled) are handled separately by the caller. */
export const limitReached = (a: FeatureAccess, used: number) => a.enabled && a.limit !== null && used >= a.limit;

/** Start of the current reset window (UTC), for usage accounting. */
export function windowStart(reset: Reset, now: Date = new Date()): Date | null {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (reset === "day") return d;
  if (reset === "week") return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000);
  if (reset === "month") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return null;
}
