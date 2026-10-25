/**
 * What may and may not be experimented on (M28).
 *
 * Default is DENY: a surface must be an exact member of ALLOWED_SURFACES, and must also not trip the hard DENY list.
 * The deny list is enforced here, again in SQL (migration 0080 `experiments_surface_denied`), and documented in
 * docs/EXPERIMENTS.md. A unit test asserts that this file and the SQL carry the same tokens, so they cannot drift.
 *
 * An experiment may change how something is PRESENTED or WHEN something non-authoritative happens. It may never change
 * what is true: scholarship facts, eligibility, verification, evidence/readiness/mastery rules, certificates, security,
 * authentication, payment authority or entitlement, scam analysis, or ranking/priority of opportunities.
 */

export type ExperimentArea = "search" | "product" | "learning" | "conversion" | "distribution" | "referrals" | "partnerships";

export interface AllowedSurface {
  area: ExperimentArea;
  description: string;
  /** Pricing PRESENTATION is only experimentable when the billing owner has opted in (recorded on the definition). */
  requiresBillingOptIn?: boolean;
  /** Surfaces that message users must carry a trust guardrail (complaint or unsubscribe rate). */
  messagesUsers?: boolean;
}

export const ALLOWED_SURFACES: Readonly<Record<string, AllowedSurface>> = {
  "copy.landing_headline": { area: "conversion", description: "Headline and sub-headline wording on public landing pages (never claims about opportunities)." },
  "copy.cta_label": { area: "conversion", description: "Wording of calls to action." },
  "copy.empty_state": { area: "product", description: "Wording of empty and zero-result states." },
  "copy.onboarding": { area: "product", description: "Wording inside onboarding." },
  "copy.learn_intro": { area: "learning", description: "Introductory wording on the learn catalogue (not course content, assessments or results)." },
  "copy.search_suggestions": { area: "search", description: "Wording of search prompts and suggestion chips (not result ranking)." },
  "order.onboarding_steps": { area: "product", description: "Order of onboarding steps that do not gate eligibility or verification." },
  "order.home_modules": { area: "product", description: "Order of non-authoritative home modules." },
  "layout.explore_cards": { area: "search", description: "Visual layout of listing cards (information shown stays identical)." },
  "layout.landing_sections": { area: "conversion", description: "Arrangement of landing page sections." },
  "layout.learn_catalogue": { area: "learning", description: "Visual layout of the learn catalogue." },
  "reminder.timing": { area: "product", description: "When a user-requested reminder is sent (never what it says about a deadline).", messagesUsers: true },
  "reminder.copy": { area: "product", description: "Wording of reminder messages (facts are inserted from canonical data, never varied).", messagesUsers: true },
  "distribution.post_copy": { area: "distribution", description: "Wording of our own social/distribution posts.", messagesUsers: true },
  "distribution.post_timing": { area: "distribution", description: "Posting time of our own distribution jobs." },
  "referral.invite_copy": { area: "referrals", description: "Wording of the invite message and share sheet.", messagesUsers: true },
  "partnership.outreach_copy": { area: "partnerships", description: "Wording of partner outreach we send.", messagesUsers: true },
  "pricing.presentation": { area: "conversion", description: "How plans are presented (layout, wording, ordering). Never price, entitlement or what a plan includes.", requiresBillingOptIn: true },
};

export interface DenyRule {
  id: string;
  /** Why it is denied, shown to the person defining the experiment. */
  reason: string;
  /** Lower-case tokens; a surface id, a declared `touches` entry or a variant parameter name containing one is denied. */
  tokens: readonly string[];
}

export const DENY_RULES: readonly DenyRule[] = [
  { id: "scholarship_truth", reason: "Scholarship and opportunity facts are verified truth.", tokens: ["scholarship", "opportunity_fact", "deadline", "award", "funding_amount", "provider_fact"] },
  { id: "eligibility_truth", reason: "Eligibility is deterministic server logic.", tokens: ["eligib", "qualif"] },
  { id: "verification", reason: "Verification state is evidence-backed truth.", tokens: ["verif", "provenance", "source_trust"] },
  { id: "evidence_rules", reason: "Evidence levels and rules decide what a learner has shown.", tokens: ["evidence", "skill_level"] },
  { id: "readiness_rules", reason: "Readiness is a computed state, not a presentation.", tokens: ["readiness"] },
  { id: "mastery_rules", reason: "Assessments, grading and mastery are deterministic.", tokens: ["mastery", "assessment", "grading", "rubric", "completion"] },
  { id: "certificates", reason: "Certificates are issued only by deterministic completion rules.", tokens: ["certificate", "credential"] },
  { id: "security", reason: "Security controls are never varied.", tokens: ["security", "csrf", "rate_limit", "captcha", "csp", "cors"] },
  { id: "authentication", reason: "Authentication and session handling are never varied.", tokens: ["auth", "login", "password", "session", "token", "signin", "signup_verification"] },
  { id: "payment_authority", reason: "Payment authority and entitlement are never varied.", tokens: ["payment", "paystack", "billing", "entitle", "subscription", "price_amount", "pricing.amount", "pricing.entitlement", "plan_gate", "paywall_gate"] },
  { id: "scam_analysis", reason: "Scam and risk analysis must not depend on a variant.", tokens: ["scam", "risk_score", "fraud"] },
  { id: "ranking_truth", reason: "Ranking and priority change what is shown as best; Plus must not affect them either.", tokens: ["ranking", "priority", "fit_score", "match_score", "plus_status"] },
  { id: "truth_change", reason: "Anything that changes what is true is out of scope.", tokens: ["truth", "canonical", "ledger"] },
];

export interface SurfaceIssue {
  code: "not_allowed" | "denied" | "billing_opt_in_required";
  surface: string;
  rule?: string;
  message: string;
}

const norm = (s: string) => s.trim().toLowerCase();

/** The deny rule a string trips, if any. Matches on tokens anywhere in the identifier. */
export function matchDenyRule(identifier: string): DenyRule | null {
  const id = norm(identifier);
  for (const r of DENY_RULES) if (r.tokens.some((t) => id.includes(t))) return r;
  return null;
}

export function isDeniedSurface(identifier: string): boolean {
  return matchDenyRule(identifier) !== null;
}

/** Validate one surface identifier (the experiment's surface, or something a variant declares it touches). */
export function checkSurface(surface: string, opts: { billingOptIn?: boolean } = {}): SurfaceIssue | null {
  const id = norm(surface);
  const rule = matchDenyRule(id);
  if (rule) return { code: "denied", surface, rule: rule.id, message: `"${surface}" is on the deny list (${rule.id}): ${rule.reason}` };
  const allowed = Object.prototype.hasOwnProperty.call(ALLOWED_SURFACES, id) ? ALLOWED_SURFACES[id] : undefined;
  if (!allowed) return { code: "not_allowed", surface, message: `"${surface}" is not an allow-listed experiment surface.` };
  if (allowed.requiresBillingOptIn && !opts.billingOptIn) {
    return { code: "billing_opt_in_required", surface, message: `"${surface}" needs the billing owner's recorded opt-in.` };
  }
  return null;
}

/** Variant parameter NAMES (not values) are scanned too, so a variant cannot smuggle in "eligibility_override: true". */
export function scanParamNames(params: unknown, path = "params"): SurfaceIssue[] {
  const out: SurfaceIssue[] = [];
  if (params && typeof params === "object") {
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
      const rule = matchDenyRule(k);
      if (rule) out.push({ code: "denied", surface: `${path}.${k}`, rule: rule.id, message: `Variant parameter "${path}.${k}" names a denied concern (${rule.id}).` });
      out.push(...scanParamNames(v, `${path}.${k}`));
    }
  }
  return out;
}

export const surfaceArea = (surface: string): ExperimentArea | null => ALLOWED_SURFACES[norm(surface)]?.area ?? null;
export const surfaceMessagesUsers = (surface: string): boolean => ALLOWED_SURFACES[norm(surface)]?.messagesUsers ?? false;
