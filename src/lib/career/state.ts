import type { ActionKind, Importance, Level, ReadinessLabel, RequirementStatus } from "@/domain/career/types";
import { READINESS_DISCLAIMER } from "./copy";
import { careerDeps, type CareerDeps } from "./deps";
import { buildOverview, type CareerOverview, type GapKind } from "./overview";
import type { CareerDelta } from "./snapshot";

/**
 * A compact, stable summary of one learner's career state, for other workstreams (the Career Twin, Today, Passport) to read.
 * It carries facts the deterministic domain computed: no model output, no hiring probability. `unknown` stays unknown: a learner with no goal
 * gets `hasGoal: false` and null fields, never a guess.
 */
export interface CareerStateSummary {
  hasGoal: boolean;
  goal: { id: string; roleId: string; roleName: string; family: string; seniority: string | null; geography: string | null; horizonMonths: number | null; workStyle: string | null; constraints: string | null } | null;
  label: ReadinessLabel | null;
  /** Requirement coverage 0-100. Evidence against the role's requirements, never a chance of being hired. */
  coverage: number | null;
  gaps: Array<{ skill: string; skillName: string; importance: Importance; status: RequirementStatus; kind: GapKind; level: Level; target: Level }>;
  nextBestAction: { kind: ActionKind; skill: string | null; skillName: string | null; courseSlug: string | null; title: string; because: string[] } | null;
  lastDelta: CareerDelta | null;
  lastSnapshotAt: string | null;
  disclaimer: string;
}

/** Pure projection of an overview. */
export function summarizeOverview(o: CareerOverview, lastSnapshotAt: string | null = null): CareerStateSummary {
  const p = o.primary;
  if (!p) return { hasGoal: false, goal: null, label: null, coverage: null, gaps: [], nextBestAction: null, lastDelta: null, lastSnapshotAt, disclaimer: READINESS_DISCLAIMER };
  const a = p.nextBestAction.primary;
  return {
    hasGoal: true,
    goal: { id: p.goal.id, roleId: p.role.id, roleName: p.role.name, family: p.role.family, seniority: p.goal.seniority, geography: p.goal.geography, horizonMonths: p.goal.horizonMonths, workStyle: p.goal.workStyle, constraints: p.goal.constraints },
    label: p.readiness.label,
    coverage: p.readiness.coverage,
    gaps: p.gaps.slice(0, 10).map((g) => ({ skill: g.skill, skillName: g.skillName, importance: g.importance, status: g.status, kind: g.kind, level: g.level, target: g.target })),
    nextBestAction: { kind: a.kind, skill: a.skill, skillName: a.skillName, courseSlug: a.courseSlug, title: a.title, because: a.because },
    lastDelta: p.changes,
    lastSnapshotAt,
    disclaimer: READINESS_DISCLAIMER,
  };
}

/**
 * Summary for one learner id. `userId` MUST come from an authenticated session or a trusted server-side event. Server only.
 * Reads goals through the service role for that one user; it never writes.
 */
export async function summarizeCareerState(userId: string, deps: CareerDeps = careerDeps()): Promise<CareerStateSummary> {
  const [goal, evidence, snapshots] = await Promise.all([deps.admin.primaryGoal(userId), deps.evidence(userId), deps.admin.snapshots(userId, 60)]);
  const overview = buildOverview({ goals: goal ? [goal] : [], evidence, content: deps.content(), snapshots, today: deps.today(), opportunities: (role) => deps.opportunities(role, deps.today()) });
  const mine = goal ? snapshots.filter((s) => s.goalId === goal.id) : [];
  return summarizeOverview(overview, mine[0]?.computedAt ?? null);
}
