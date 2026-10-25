import type { Outcome, Authority } from "@/domain/mastery/policy";
import type { TaskKind } from "@/domain/mastery/tasks";

/** Persistence port for mastery records. The Supabase implementation is supabase-store.ts; tests inject memory-store.ts. */

export interface SubmissionRow {
  id: string;
  userId: string;
  taskKind: TaskKind;
  taskId: string;
  taskVersion: string;
  revisionNo: number;
  parentId: string | null;
  content: Record<string, unknown>;
  links: string[];
  filePath: string | null;
  fileMime: string | null;
  fileSize: number | null;
  createdAt: string;
}

export type EvaluatorType = "deterministic" | "ai_proposal" | "reviewer" | "review_request" | "decision";

export interface EvaluationRow {
  id: string;
  submissionId: string;
  userId: string;
  evaluatorType: EvaluatorType;
  evaluatorRef: string | null;
  reviewerId: string | null;
  rubricId: string;
  rubricVersion: string;
  criteria: Record<string, unknown>;
  hardPassed: boolean | null;
  independentPassed: boolean | null;
  verdict: "approve" | "revise" | "reject" | null;
  outcome: Outcome | null;
  authority: Authority | null;
  score: number | null;
  feedback: Record<string, unknown>;
  createdAt: string;
}
export type NewEvaluation = Omit<EvaluationRow, "id" | "createdAt">;

export interface NewSubmission {
  userId: string;
  taskKind: TaskKind;
  taskId: string;
  taskVersion: string;
  content: Record<string, unknown>;
  links: string[];
  filePath: string | null;
  fileMime: string | null;
  fileSize: number | null;
}

export class ResubmissionBlocked extends Error {}

export interface MasteryStore {
  /** Atomic: returns the existing row for identical content (created=false); throws ResubmissionBlocked per the revision rules. */
  createSubmission(input: NewSubmission): Promise<{ row: SubmissionRow; created: boolean }>;
  getSubmission(id: string): Promise<SubmissionRow | null>;
  listSubmissions(userId: string, limit?: number): Promise<SubmissionRow[]>;
  listEvaluations(submissionId: string): Promise<EvaluationRow[]>;
  /** Append-only. Implementations (and the database) refuse rows that break the integrity rules. */
  addEvaluation(row: NewEvaluation): Promise<EvaluationRow>;
  pendingReview(limit?: number): Promise<SubmissionRow[]>;
  countAttemptsSince(userId: string, assessmentId: string, sinceIso: string): Promise<number>;
  recordAttempt(a: { userId: string; assessmentId: string; assessmentVersion: string; answers: Record<string, unknown>; results: unknown; score: number; threshold: number; passed: boolean }): Promise<string>;
}

export const latestDecision = (evals: EvaluationRow[]): EvaluationRow | null => [...evals].reverse().find((e) => e.evaluatorType === "decision") ?? null;
