import { diagnose } from "../../src/domain/career/diagnosis";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import type { EvidenceAuthority, EvidenceKind, EvidenceRecord, Level } from "../../src/domain/career/types";
import { emptyInterviewState, mergedFramework, type LaunchAction, type LaunchNba } from "../../src/domain/launch";
import type { FundingCandidate, TwinApplication, TwinInput, TwinLearningItem } from "../../src/domain/twin";

export const NOW = "2026-10-25T10:00:00.000Z";
export const TODAY = "2026-10-25";
export const ROLE_ID = "ai-automation-specialist";
export const ROLE = FRAMEWORKS.flatMap((f) => f.roles).find((r) => r.id === ROLE_ID)!;

const AUTH: Record<EvidenceKind, EvidenceAuthority> = { self_declared: "learner", lesson_completed: "system", exercise_completed: "system", assessment_passed: "system", project_accepted: "rubric", simulation_passed: "rubric", external_validated: "external" };
let n = 0;
export const ev = (skill: string, kind: EvidenceKind, at = "2026-10-20T08:00:00.000Z", authority: EvidenceAuthority = AUTH[kind]): EvidenceRecord => ({ id: `e${++n}`, skill, kind, authority, at });

/** The weakest kind that reaches a level, so a "ready" learner is built from real evidence rules. */
const KIND_FOR: Partial<Record<Level, EvidenceKind>> = { exposed: "self_declared", learning: "lesson_completed", practised: "exercise_completed", assessed: "assessment_passed", demonstrated: "project_accepted", validated: "external_validated" };
export function evidenceMeeting(level: "target" | Level = "target"): EvidenceRecord[] {
  return ROLE.requirements.map((r) => ev(r.skill, KIND_FOR[level === "target" ? r.target : level]!));
}
export const claimsOnly = (): EvidenceRecord[] => ROLE.requirements.map((r) => ev(r.skill, "self_declared"));

export const skillNames: Record<string, string> = Object.fromEntries(FRAMEWORKS.flatMap((f) => f.skills.map((s) => [s.id, s.name])));

export const GOAL = { roleId: ROLE_ID, roleName: ROLE.name };

export function launchAction(over: Partial<LaunchAction> & { kind: LaunchAction["kind"]; tier: number }): LaunchAction {
  return { title: `Action ${over.kind}`, because: ["Because."], urgent: false, tierLabel: "t", target: { type: "skill", id: over.kind }, href: "/app/learn", daysLeft: null, ...over } as LaunchAction;
}
export const nba = (primary: LaunchAction | null, ...queue: LaunchAction[]): LaunchNba => ({ primary, queue, considered: (primary ? 1 : 0) + queue.length });

export function funding(over: Partial<FundingCandidate> = {}): FundingCandidate {
  return { kind: "start-application", title: "Start your application for Delta", cta: "Start", href: "/app/s/delta", reason: "Everything is ready.", urgent: false, external: false, oppId: "delta", daysLeft: 30, hasApplication: false, ...over };
}

export function application(over: Partial<TwinApplication> = {}): TwinApplication {
  return { id: "app1", oppId: "delta", title: "Delta Scholarship", kindLabel: "Scholarship", track: "funding", status: "in-progress", daysLeft: 20, deadline: "2026-11-14", requirementsDone: 2, requirementsTotal: 5, nextStep: "Upload transcript", href: "/app/applications/app1", createdAt: "2026-10-01T09:00:00.000Z", submittedAt: null, ...over };
}

export function learningItem(over: Partial<TwinLearningItem> = {}): TwinLearningItem {
  return { slug: "python-for-ai", title: "Python for AI", lessonsPassed: 3, lessonsTotal: 10, minutesRemaining: 90, completed: false, resume: { id: "l4", title: "Functions", href: "/learn/python-for-ai/l4" }, lastSeenAt: "2026-10-24T18:00:00.000Z", href: "/learn/python-for-ai/l4", ...over };
}

/** A signed-in learner with a goal, nothing recorded, and nothing saved. */
export function base(over: Partial<TwinInput> = {}): TwinInput {
  const evidence = over.evidence ?? [];
  const diagnosis = diagnose(mergedFramework(), ROLE_ID, evidence);
  return {
    now: NOW,
    today: TODAY,
    account: "ready",
    firstName: "Ada",
    profile: { blockers: [], strengthPct: 80, missing: [] },
    career: { goal: GOAL, diagnosis, change: null, lastSnapshotAt: null },
    evidence,
    skillNames,
    learning: [],
    interviews: emptyInterviewState(),
    launch: nba(null),
    funding: null,
    applications: [],
    saved: [],
    fits: [],
    rows: [],
    notices: [],
    todayEdition: { date: TODAY, noNews: false, counts: { newlyVerified: 2, changed: 1, closingSoon: 3, open: 40 } },
    ...over,
  };
}

