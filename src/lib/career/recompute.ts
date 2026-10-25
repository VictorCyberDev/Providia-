import { diagnose, nextBestAction } from "@/domain/career/diagnosis";
import type { EvidenceChange, EvidenceRecorder } from "@/lib/learn/types";
import { careerDeps, type CareerDeps } from "./deps";
import { findRole, careerRegistry } from "./framework";
import { buildSnapshot, snapshotDelta, type CareerDelta, type SnapshotData } from "./snapshot";

/**
 * The career feedback loop (M14.7). After any change to a learner's evidence, recompute their diagnosis for the PRIMARY goal and append a compact
 * snapshot, so "what changed since last time" and progress over time can be shown.
 *
 * - Deterministic: the same domain functions as the page (diagnose, nextBestAction). No model is involved.
 * - Idempotent: an unchanged state is not stored again (the database function compares the state hash), so calling this twice is harmless.
 * - Scoped: the user id comes from the evidence event (an authenticated learner flow), never from a request body. The snapshot function
 *   refuses a goal that does not belong to that user.
 * - Best effort: the evidence is already stored when this runs. A failure here never undoes it and is never thrown at the learner;
 *   the page recomputes on the next read anyway.
 */
export interface RecomputeResult {
  skipped: "no_goal" | "unknown_role" | null;
  stored: boolean;
  snapshot: SnapshotData | null;
  /** The live state compared with the previous snapshot for this goal. */
  delta: CareerDelta | null;
}

export async function recomputeCareer(userId: string, deps: CareerDeps = careerDeps()): Promise<RecomputeResult> {
  const goal = await deps.admin.primaryGoal(userId);
  if (!goal) return { skipped: "no_goal", stored: false, snapshot: null, delta: null };
  const ref = findRole(goal.roleId);
  if (!ref) return { skipped: "unknown_role", stored: false, snapshot: null, delta: null };

  const [evidence, previous] = await Promise.all([deps.evidence(userId), deps.admin.snapshots(userId, 20)]);
  const diagnosis = diagnose(ref.framework, ref.role.id, evidence);
  const nba = nextBestAction(ref.framework, diagnosis, evidence, deps.content().offers);
  const snapshot = buildSnapshot(goal.id, diagnosis, nba.primary);
  const last = previous.find((s) => s.goalId === goal.id) ?? null;
  const stored = await deps.admin.appendSnapshot(userId, snapshot);
  const skillName = (id: string) => careerRegistry().skills.get(id)?.name ?? id;
  return { skipped: null, stored, snapshot, delta: snapshotDelta(last, snapshot, skillName) };
}

/** Never throws: used from hooks that run after the evidence is already safely stored. */
export async function recomputeCareerSafely(userId: string, deps?: CareerDeps): Promise<RecomputeResult | null> {
  try {
    return await recomputeCareer(userId, deps);
  } catch (e) {
    console.error("career recompute failed", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

/**
 * Wraps Learn's evidence recorder: after Learn writes evidence (lesson_completed, assessment_passed) the learner's career snapshot is recomputed.
 * Learn's own result is returned unchanged. Wire it once in src/lib/learn/runtime.ts (see docs/integration/career.md):
 *   evidence: withCareerRecompute(ledgerRecorder)
 */
export function withCareerRecompute(inner: EvidenceRecorder, deps?: CareerDeps): EvidenceRecorder {
  return {
    async record(userId: string, intents): Promise<EvidenceChange[]> {
      const changes = await inner.record(userId, intents);
      if (changes.some((c) => c.recorded)) await recomputeCareerSafely(userId, deps);
      return changes;
    },
  };
}
