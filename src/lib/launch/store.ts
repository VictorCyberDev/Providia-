import type { InterviewEvaluation } from "@/domain/launch/interview-eval";
import type { ScorePoint } from "@/domain/launch/interview-progress";
import type { AiFeedback } from "@/domain/launch/interview-ai";
import type { LaunchFacts, LaunchPrefs } from "@/domain/launch/types";

/**
 * Persistence port for Career Launch. The Supabase implementation is supabase-store.ts (migrations 0061-0064); tests inject memory-store.ts.
 * Interview records here are practice data. None of these methods can write skill evidence, and none takes evidence as input.
 */
export interface PlanEntry {
  setId: string;
  questionId: string;
  competency: string;
  competencyLabel: string;
}

export interface SessionRow {
  id: string;
  userId: string;
  kind: "role" | "behavioural" | "scholarship";
  roleId: string | null;
  opportunitySlug: string | null;
  plan: PlanEntry[];
  rotation: number;
  status: "active" | "completed" | "abandoned";
  createdAt: string;
  completedAt: string | null;
}

export interface ResponseRow {
  id: string;
  sessionId: string;
  userId: string;
  setId: string;
  questionId: string;
  competency: string;
  answer: string;
  wordCount: number;
  durationSeconds: number | null;
  createdAt: string;
}

export interface EvaluationRecord {
  id: string;
  responseId: string;
  userId: string;
  evaluator: "deterministic" | "ai_feedback";
  evalVersion: string;
  setVersion: string | null;
  score: number | null;
  band: string | null;
  /** The full deterministic evaluation (criteria, structure, flags, advice) for deterministic rows. */
  detail: InterviewEvaluation | null;
  /** Sanitised advice for ai_feedback rows. */
  feedback: AiFeedback | null;
  provider: string | null;
  createdAt: string;
}

export interface NewSession {
  userId: string;
  kind: SessionRow["kind"];
  roleId: string | null;
  opportunitySlug: string | null;
  plan: PlanEntry[];
  rotation: number;
}
export interface NewResponse {
  sessionId: string;
  userId: string;
  setId: string;
  questionId: string;
  competency: string;
  answer: string;
  wordCount: number;
  durationSeconds: number | null;
}
export interface NewEvaluation {
  responseId: string;
  userId: string;
  evaluator: "deterministic" | "ai_feedback";
  evalVersion: string;
  setVersion: string | null;
  detail?: InterviewEvaluation;
  feedback?: AiFeedback;
  provider?: string;
}

export class DuplicateAnswer extends Error {}

export interface LaunchProfileRow {
  facts: LaunchFacts;
  prefs: LaunchPrefs;
}

export interface LaunchStore {
  createSession(s: NewSession): Promise<SessionRow>;
  getSession(id: string): Promise<SessionRow | null>;
  listSessions(userId: string, limit: number): Promise<SessionRow[]>;
  completeSession(id: string, userId: string, at: string): Promise<SessionRow>;
  /** Throws DuplicateAnswer when the question was already answered in the session. */
  addResponse(r: NewResponse): Promise<ResponseRow>;
  listResponses(sessionId: string): Promise<ResponseRow[]>;
  addEvaluation(e: NewEvaluation): Promise<EvaluationRecord>;
  listEvaluations(responseIds: string[]): Promise<EvaluationRecord[]>;
  /** Deterministic points only, oldest first, for the trend. */
  progressPoints(userId: string, limit: number): Promise<Array<Omit<ScorePoint, "label"> & { setId: string; sessionId: string }>>;
  countSessionsSince(userId: string, sinceIso: string): Promise<number>;
  countResponsesSince(userId: string, sinceIso: string): Promise<number>;
  getProfile(userId: string): Promise<LaunchProfileRow | null>;
  saveProfile(userId: string, p: LaunchProfileRow): Promise<void>;
}
