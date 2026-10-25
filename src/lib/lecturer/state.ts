import { loadEvidence } from "@/lib/career/evidence-server";
import { supabaseLearnReads } from "@/lib/learn/lecturer-reads";
import { courseBySlug } from "@/lib/learn/source";
import type { AttemptStatus, CheckpointAttempt, LearnerSummary, SkillAttemptSummary } from "@/domain/lecturer/types";

/**
 * Read-only access to learner state for the lecturer. READ ONLY: nothing in this module writes evidence,
 * completion or attempts. Evidence comes from the career ledger (loadEvidence); lesson progress and assessment
 * attempts come from the Learn tables (migrations 0050 and 0052) through the narrow read port below.
 * Anything that cannot be established stays unknown (null) and is never guessed.
 */
export interface StatePort {
  evidence(userId: string): Promise<LearnerSummary["evidence"]>;
  completedLessonIds(userId: string, courseSlug: string): Promise<string[] | null>;
  attemptSummary(userId: string, courseSlug: string): Promise<SkillAttemptSummary[] | null>;
  /** Whether a graded assessment attempt is live for this learner and course. */
  attemptStatus(userId: string, courseSlug: string): Promise<AttemptStatus>;
}

/** The only reads the lecturer needs from Learn. Rows carry no item ids, no item text and no answers. */
export interface LearnReads {
  /** Number of assessment attempts of this course, in ANY version, that were started and not yet graded or expired. */
  openAttempts(userId: string, slug: string): Promise<number>;
  passedLessons(userId: string, slug: string, version: string): Promise<string[]>;
  /** Correctness per skill of the most recent graded attempt of this version, or null when there is none. */
  latestGradedBySkill(userId: string, slug: string, version: string): Promise<Array<{ skill: string; correct: boolean }> | null>;
}

/**
 * The lecturer's state port over Learn's tables.
 *
 * Integrity: `attemptStatus` is live while ANY assessment attempt for the course is open, whatever its version or age. An open attempt can
 * still be submitted, so it is still a live graded attempt. If the status cannot be read the answer is `{live: true, known: false}`:
 * unknown is treated as restricted, never as free, because the cost of a wrong "not live" is leaked answers while the cost of a wrong
 * "live" is one refused question.
 */
export function learnState(reads: LearnReads, evidence: StatePort["evidence"] = (userId) => loadEvidence(userId), versionOf: (slug: string) => string | null = (slug) => courseBySlug(slug)?.version ?? null): StatePort {
  return {
    evidence,
    async completedLessonIds(userId, courseSlug) {
      const version = versionOf(courseSlug);
      if (!version) return null;
      try {
        return await reads.passedLessons(userId, courseSlug, version);
      } catch {
        return null;
      }
    },
    async attemptSummary(userId, courseSlug) {
      const version = versionOf(courseSlug);
      if (!version) return null;
      try {
        const rows = await reads.latestGradedBySkill(userId, courseSlug, version);
        if (rows === null) return [];
        const by = new Map<string, SkillAttemptSummary>();
        for (const r of rows) {
          const s = by.get(r.skill) ?? { skill: r.skill, correct: 0, total: 0 };
          s.total += 1;
          if (r.correct) s.correct += 1;
          by.set(r.skill, s);
        }
        return [...by.values()].sort((a, b) => a.skill.localeCompare(b.skill));
      } catch {
        return null;
      }
    },
    async attemptStatus(userId, courseSlug) {
      try {
        return { live: (await reads.openAttempts(userId, courseSlug)) > 0, known: true };
      } catch {
        return { live: true, known: false };
      }
    },
  };
}

export const defaultState: StatePort = learnState(supabaseLearnReads());

export async function loadLearner(port: StatePort, userId: string, courseSlug: string, checkpointAttempts: CheckpointAttempt[]): Promise<LearnerSummary> {
  const [evidence, completedLessonIds, attemptSummary] = await Promise.all([
    port.evidence(userId).catch(() => []),
    port.completedLessonIds(userId, courseSlug).catch(() => null),
    port.attemptSummary(userId, courseSlug).catch(() => null),
  ]);
  return { evidence, completedLessonIds, attemptSummary, checkpointAttempts };
}
