import type { EvidenceRecord, Level } from "@/domain/career/types";

/**
 * AI Lecturer domain types (M14-AI). Everything here is pure data.
 * The lecturer TEACHES from canonical state. It never decides or records truth:
 * completion, assessment results, evidence, certificates and project validation are not representable in these types.
 */
export const MODES = [
  "explain-differently",
  "simplify",
  "go-deeper",
  "another-example",
  "socratic",
  "quiz-me",
  "check-understanding",
  "hint",
  "explain-incorrect",
  "connect-career",
  "recommend-revision",
  "follow-up",
] as const;
export type LecturerMode = (typeof MODES)[number];
export type RequestedMode = LecturerMode | "auto";

export type Surface = "lesson" | "assessment" | "project";
export type Depth = "foundation" | "standard" | "stretch";

/** One checkpoint answer the learner gave on the lesson page. Correctness is computed here, never trusted from the client. */
export interface CheckpointAttempt {
  index: number;
  selected: number;
}

/** Summary of earlier graded work per skill. No item ids, no item text, no answers. */
export interface SkillAttemptSummary {
  skill: string;
  correct: number;
  total: number;
}

/** Minimum learner state the lecturer may see. Deliberately has no name, email, documents or Vault content. */
export interface LearnerSummary {
  /** Valid evidence records (any skill; buildContext keeps only those relevant to this lesson). */
  evidence: EvidenceRecord[];
  /** null = unknown (stays unknown; never guessed). */
  completedLessonIds: string[] | null;
  checkpointAttempts: CheckpointAttempt[];
  attemptSummary: SkillAttemptSummary[] | null;
}

export interface AttemptStatus {
  /** True while a graded assessment attempt is in progress. */
  live: boolean;
  /** False when the server could not establish the status. */
  known: boolean;
}

export interface ContextSkill {
  skill: string;
  name: string;
  level: Level;
  levelLabel: string;
}

/** Bounded, minimised context handed to the model as DATA. */
export interface LecturerContext {
  course: { slug: string; title: string; level: string; school: string; learnerOutcome: string };
  lesson: {
    id: string;
    title: string;
    position: string;
    objectives: string[];
    explanation: string;
    example: { title: string; body: string };
    workedExample: { title: string; steps: string[] } | null;
    misconception: { belief: string; correction: string };
    exercisePrompt: string;
    checkpoints: Array<{
      index: number;
      question: string;
      choices: string[];
      /** Present only for a checkpoint the learner has already answered (formative, on the lesson page). */
      attempted?: { selected: number; correct: boolean; correctChoice: number; explanation: string };
    }>;
    recap: string;
  };
  siblingLessonTitles: string[];
  progress: { completedLessons: number | null; totalLessons: number };
  skills: ContextSkill[];
  prerequisiteGaps: ContextSkill[];
  weakSkills: string[];
  strongSkills: string[];
  goal: { roleName: string; links: Array<{ skill: string; skillName: string; why: string; target: Level }> } | null;
}

export interface BuiltContext {
  context: LecturerContext;
  /** What was deliberately NOT sent, and what was trimmed to fit the budget. */
  excluded: string[];
  budget: { limitTokens: number; usedTokens: number; trimmed: boolean };
}

export interface TeachingPlan {
  mode: LecturerMode;
  depth: Depth;
  /** Prerequisite skills to revisit first. Empty when none were found. */
  remediation: ContextSkill[];
  careerFraming: LecturerContext["goal"];
  /** Why the plan is what it is, in plain language, from real state. */
  reasons: string[];
}

export interface LecturerQuizItem {
  question: string;
  choices?: string[];
  /** Index into the lesson's checkpoints when this is a real checkpoint (checked server-side by action "check"). Absent = ungraded reflection. */
  checkpointIndex?: number;
  graded: false;
}

/** The only shape the API returns. There is no field that can carry an answer key. */
export interface LecturerResponse {
  mode: LecturerMode | "refusal";
  message: string;
  hints?: string[];
  quiz?: LecturerQuizItem[];
  followUps?: string[];
  plan: { reasons: string[] };
  degraded: boolean;
  degradedReason?: "model-unavailable" | "daily-limit" | "rate-limited" | "assessment-integrity" | "safety";
}
