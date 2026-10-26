import { careerRegistry } from "./framework";
import type { CareerDeps } from "./deps";
import { buildOverview, type CareerOverview } from "./overview";
import { snapshotDelta, type CareerDelta, type SnapshotRow } from "./snapshot";
import type { GoalStore } from "./store";

/**
 * Reads for the signed-in learner. `goals` is bound to that learner's own session, so goals and snapshots are theirs by construction;
 * `userId` is only used for the evidence ledger and the snapshot write, and it must be the authenticated id.
 */
const HISTORY = 60;

export async function loadCareerOverview(userId: string, goals: GoalStore, deps: CareerDeps, opts: { persist?: boolean } = {}): Promise<CareerOverview> {
  const build = (g: Awaited<ReturnType<GoalStore["list"]>>, evidence: Awaited<ReturnType<CareerDeps["evidence"]>>, snapshots: SnapshotRow[]) =>
    buildOverview({ goals: g, evidence, content: deps.content(), snapshots, today: deps.today(), opportunities: (role) => deps.opportunities(role, deps.today()) });

  const [goalList, evidence, snapshots] = await Promise.all([goals.list(), deps.evidence(userId), goals.snapshots(HISTORY)]);
  const overview = build(goalList, evidence, snapshots);
  if (opts.persist && overview.live) {
    // Reading the page keeps history current even when no hook has fired yet. Identical state is never stored twice. A failure here must not break the page.
    try {
      if (await deps.admin.appendSnapshot(userId, overview.live)) return build(goalList, evidence, await goals.snapshots(HISTORY));
    } catch (e) {
      console.error("career snapshot persist failed", e instanceof Error ? e.message : "unknown error");
    }
  }
  return overview;
}

export interface ChangesView {
  goalId: string | null;
  roleId: string | null;
  delta: CareerDelta | null;
  history: Array<{ at: string; label: string; coverage: number; met: number; gaps: number; unknown: number; nextAction: { kind: string; skill: string | null } }>;
}

/** What changed since last time, and the stored timeline for the primary goal (oldest first). */
export async function loadChanges(userId: string, goals: GoalStore, deps: CareerDeps): Promise<ChangesView> {
  const overview = await loadCareerOverview(userId, goals, deps, { persist: true });
  const goal = overview.primary?.goal ?? null;
  if (!goal) return { goalId: null, roleId: null, delta: null, history: [] };
  const snaps = (await goals.snapshots(HISTORY)).filter((s) => s.goalId === goal.id);
  const nameOf = (id: string) => careerRegistry().skills.get(id)?.name ?? id;
  return {
    goalId: goal.id,
    roleId: goal.roleId,
    delta: snapshotDelta(snaps[1] ?? null, snaps[0] ?? { goalId: goal.id, roleId: goal.roleId, label: overview.primary!.readiness.label, coverage: overview.primary!.readiness.coverage, metCount: overview.primary!.readiness.counts.met, nbaKind: overview.primary!.nextBestAction.primary.kind, nbaSkill: overview.primary!.nextBestAction.primary.skill, levels: {} }, nameOf),
    history: [...snaps].reverse().map((s) => ({ at: s.computedAt, label: s.label, coverage: s.coverage, met: s.metCount, gaps: s.gapCount, unknown: s.unknownCount, nextAction: { kind: s.nbaKind, skill: s.nbaSkill } })),
  };
}
