import type { ProvidiaUserContext } from "../context/types";
import { isOpenRequirement } from "../requirements/resolver";
import type { ResolvedAction, ResolvedRequirement } from "../requirements/types";

/** Readiness for one application, counted over required scholarship-stage requirements only. */
export interface ApplicationReadiness {
  ready: number;
  total: number;
  pct: number;
  blockers: ResolvedRequirement[];
  next: ResolvedRequirement | null;
}

const counted = (r: ResolvedRequirement) => r.requirement.required && r.requirement.scope === "scholarship" && r.status !== "not_applicable";

export function applicationReadiness(resolved: ResolvedRequirement[]): ApplicationReadiness {
  const all = resolved.filter(counted);
  const ready = all.filter((r) => r.status === "satisfied").length;
  const open = all.filter(isOpenRequirement);
  const doable = open.filter((r) => r.status !== "blocked" && r.status !== "waiting_external");
  const next = [...doable].sort((a, b) => b.priority - a.priority)[0] ?? null;
  return { ready, total: all.length, pct: all.length ? Math.round((ready / all.length) * 100) : 0, blockers: open.filter((r) => r.action?.blocking), next };
}

export interface ActiveApplication {
  appId: string;
  oppId: string;
  title: string;
  daysLeft: number;
  resolved: ResolvedRequirement[];
  submitted?: boolean;
  officialUrl?: string;
}

export interface NbaInput {
  context: ProvidiaUserContext;
  applications: ActiveApplication[];
  saved: Array<{ oppId: string; title: string; daysLeft: number }>;
  strongestMatch?: { oppId: string; title: string; pct: number } | null;
  /** How many other opportunities fit after something was submitted. */
  similarCount?: number;
}

export type NbaKind = "complete_profile" | "requirement" | "waiting" | "ready_to_apply" | "continue_saved" | "review_match" | "submitted" | "browse";

export interface NextBestAction {
  kind: NbaKind;
  title: string;
  explanation: string;
  route: string;
  external?: boolean;
  /** Reason codes for analytics and tests. No personal data. */
  reasons: string[];
  applicationId?: string;
  requirementId?: string;
  action?: ResolvedAction;
  urgent: boolean;
}

const daysText = (n: number) => (n <= 0 ? "closes today" : n === 1 ? "closes tomorrow" : `closes in ${n} days`);

/** Urgency lifts the score; blocking and slow-to-issue items first. */
function score(r: ResolvedRequirement, daysLeft: number): number {
  let s = r.priority;
  if (r.action?.blocking) s += 10;
  if (daysLeft <= 7) s += 20;
  else if (daysLeft <= 14) s += 10;
  return s;
}

/**
 * What should this student do now? One answer, deterministic.
 *  1. Basics missing -> finish the three basics.
 *  2. An application in progress -> its best open requirement (nearest deadline first), else apply on the official site.
 *  3. Something saved -> start it. 4. A strong match -> review it. 5. Otherwise browse.
 */
export function nextBestAction(i: NbaInput): NextBestAction {
  const { context: c } = i;
  if (!c.progress.readiness.canMatch) {
    return { kind: "complete_profile", title: "Tell us your course", explanation: c.progress.readiness.summary, route: "/onboarding", reasons: ["profile_basics_missing"], urgent: false };
  }
  const live = i.applications.filter((a) => !a.submitted && a.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft);
  for (const a of live) {
    const ready = applicationReadiness(a.resolved);
    const open = a.resolved.filter(counted).filter(isOpenRequirement);
    const doable = open.filter((r) => r.status !== "blocked" && r.status !== "waiting_external").sort((x, y) => score(y, a.daysLeft) - score(x, a.daysLeft));
    const top = doable[0];
    if (top?.action) {
      const reasons = [`requirement_${top.requirement.type}`, ...(top.action.blocking ? ["blocking"] : []), ...(a.daysLeft <= 7 ? ["deadline_close"] : [])];
      return {
        kind: "requirement", title: top.action.title,
        explanation: `${top.action.deadlineImpact ? `${top.action.deadlineImpact} ` : ""}${a.title} ${daysText(a.daysLeft)}.`.trim(),
        route: top.action.route, ...(top.action.external ? { external: true } : {}), reasons, applicationId: a.appId, requirementId: top.requirement.id, action: top.action, urgent: a.daysLeft <= 7,
      };
    }
    if (open.length && ready.next === null) {
      const waiting = open.find((r) => r.status === "waiting_external");
      return { kind: "waiting", title: "You're waiting on something", explanation: `${waiting?.requirement.label ?? "A document"} is on its way for ${a.title}. We'll tell you when it's time to continue.`, route: `/app/applications/${a.appId}`, reasons: ["waiting_external"], applicationId: a.appId, urgent: false };
    }
    if (!open.length) {
      return { kind: "ready_to_apply", title: "Continue on the official scholarship website", explanation: `Everything Providia can help with is ready for ${a.title}. You apply on the funder's own site.`, route: a.officialUrl ?? `/app/applications/${a.appId}`, ...(a.officialUrl ? { external: true } : {}), reasons: ["all_requirements_ready"], applicationId: a.appId, urgent: a.daysLeft <= 7 };
    }
  }
  const submitted = i.applications.find((a) => a.submitted);
  if (!live.length && submitted && i.similarCount) {
    return { kind: "submitted", title: "Application submitted", explanation: `${i.similarCount} similar ${i.similarCount === 1 ? "opportunity was" : "opportunities were"} found for you.`, route: "/app/explore", reasons: ["submitted", "similar_found"], urgent: false };
  }
  const saved = [...i.saved].sort((a, b) => a.daysLeft - b.daysLeft).find((s) => s.daysLeft >= 0);
  if (saved) {
    return { kind: "continue_saved", title: "Continue the scholarship you saved", explanation: `${saved.title} ${daysText(saved.daysLeft)}. Start your application while there's time.`, route: `/app/s/${saved.oppId}`, reasons: ["saved_not_started"], urgent: saved.daysLeft <= 7 };
  }
  if (i.strongestMatch) {
    return { kind: "review_match", title: "Review your strongest match", explanation: `${i.strongestMatch.title} fits your profile.`, route: `/app/s/${i.strongestMatch.oppId}`, reasons: ["strong_match"], urgent: false };
  }
  return { kind: "browse", title: "See what fits you", explanation: "Browse scholarships picked for your country, level and course.", route: "/app/explore", reasons: ["no_matches_yet"], urgent: false };
}
