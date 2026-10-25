import { loadEvidence } from "@/lib/career/evidence-server";
import type { AttemptStatus, CheckpointAttempt, LearnerSummary, SkillAttemptSummary } from "@/domain/lecturer/types";

/**
 * Read-only access to learner state for the lecturer. READ ONLY: nothing in this module writes evidence,
 * completion or attempts. Evidence comes from the career ledger (loadEvidence); progress and attempt data come
 * from ports the learn workstream's tables can implement (see docs/integration/lecturer.md). Until they are wired,
 * those stay unknown (null), and unknown is never guessed.
 */
export interface StatePort {
  evidence(userId: string): Promise<LearnerSummary["evidence"]>;
  completedLessonIds(userId: string, courseSlug: string): Promise<string[] | null>;
  attemptSummary(userId: string, courseSlug: string): Promise<SkillAttemptSummary[] | null>;
  /** Whether a graded assessment attempt is live for this learner and course. */
  attemptStatus(userId: string, courseSlug: string): Promise<AttemptStatus>;
}

export const defaultState: StatePort = {
  evidence: (userId) => loadEvidence(userId),
  completedLessonIds: async () => null,
  attemptSummary: async () => null,
  attemptStatus: async () => ({ live: false, known: false }),
};

export async function loadLearner(port: StatePort, userId: string, courseSlug: string, checkpointAttempts: CheckpointAttempt[]): Promise<LearnerSummary> {
  const [evidence, completedLessonIds, attemptSummary] = await Promise.all([
    port.evidence(userId).catch(() => []),
    port.completedLessonIds(userId, courseSlug).catch(() => null),
    port.attemptSummary(userId, courseSlug).catch(() => null),
  ]);
  return { evidence, completedLessonIds, attemptSummary, checkpointAttempts };
}
