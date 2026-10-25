import type { Level } from "@/domain/career/types";
import type { LessonProgressRow } from "@/domain/learn/progress";
import type { SkillScore, EvidenceIntent } from "@/domain/learn/completion";

/** Error with a stable machine code. The route handlers map these to HTTP statuses; messages never contain keys or internals. */
export class LearnError extends Error {
  constructor(
    public readonly code: "rate-limited" | "unknown-lesson" | "bad-answers" | "version-drift" | "stale-attempt" | "attempt-not-open" | "attempt-not-found" | "not-complete" | "bad-name" | "conflict" | "unavailable",
    message: string,
  ) {
    super(message);
    this.name = "LearnError";
  }
}

export interface CourseVersionSnapshot {
  slug: string;
  version: string;
  contentHash: string;
  title: string;
  lessonIds: string[];
  skills: string[];
  passMark: number;
  projectRequired: boolean;
  itemCount: number;
}

export interface EnrollmentRow {
  slug: string;
  version: string;
  enrolledAt: string;
  lastLessonId: string | null;
  lastSeenAt: string | null;
}

export interface StoredLessonRow extends LessonProgressRow {
  /** Per question: what the learner chose and whether the server scored it right. The answer key is never stored. */
  lastAnswers: Array<{ chosen: number | null; correct: boolean }>;
}

export interface CheckpointRecorded {
  passed: boolean;
  thisAttemptPassed: boolean;
  bestScore: number;
  attempts: number;
  lessonsPassed: number;
  lessonsTotal: number;
}

export interface AttemptRow {
  id: string;
  slug: string;
  version: string;
  seed: string;
  itemIds: string[];
  status: "open" | "graded" | "expired";
  startedAt: string;
  submittedAt: string | null;
  correct: number | null;
  total: number | null;
  score: number | null;
  passed: boolean | null;
  skillScores: SkillScore[];
  /** shown-index choices for a graded attempt, keyed by item id */
  answers: Record<string, number | null>;
}

export interface StartedAttempt {
  attemptId: string;
  seed: string;
  itemIds: string[];
  startedAt: string;
  reused: boolean;
}

export interface GradedRow {
  item_id: string;
  skill: string;
  choice: number | null;
  correct: boolean;
}

export interface CompletionVerification {
  complete: boolean;
  lessonsOk: boolean;
  assessmentOk: boolean;
  projectOk: boolean;
  bestAttemptId: string | null;
  bestScore: number | null;
  completionId?: string;
}

export interface CertificateRow {
  certificateId: string;
  slug: string;
  version: string;
  learnerName: string;
  namePublic: boolean;
  courseTitle: string;
  skills: unknown;
  completedAt: string;
  issuedAt: string;
  status: "valid" | "revoked";
  revokedAt: string | null;
}

export interface LookupRow {
  certificate_id: string;
  status: string;
  course_title: string;
  course_slug: string;
  course_version: string;
  completed_at: string;
  issued_at: string;
  revoked_at: string | null;
  learner_name: string | null;
  name_public: boolean;
  skills: unknown;
}

/** Everything the service needs from persistence. The Supabase implementation calls the security-definer functions of 0050-0053. */
export interface LearnStore {
  registerVersion(s: CourseVersionSnapshot): Promise<boolean>;
  enroll(userId: string, slug: string, version: string): Promise<void>;
  recordCheckpoint(i: { userId: string; slug: string; version: string; lessonId: string; correct: number; total: number; answers: Array<{ chosen: number | null; correct: boolean }> }): Promise<CheckpointRecorded>;
  lessonRows(userId: string, slug: string, version: string): Promise<StoredLessonRow[]>;
  enrollment(userId: string, slug: string, version: string): Promise<EnrollmentRow | null>;
  enrollments(userId: string): Promise<EnrollmentRow[]>;
  touch(userId: string, slug: string, version: string, lessonId: string): Promise<boolean>;
  startAttempt(i: { userId: string; slug: string; version: string; seed: string; itemIds: string[]; maxPerDay: number }): Promise<StartedAttempt>;
  attempt(userId: string, attemptId: string): Promise<AttemptRow | null>;
  attempts(userId: string, slug: string, version: string): Promise<AttemptRow[]>;
  gradeAttempt(i: { userId: string; attemptId: string; rows: GradedRow[]; skillScores: SkillScore[] }): Promise<{ correct: number; total: number; score: number; passed: boolean }>;
  verifyCompletion(userId: string, slug: string, version: string, projectAccepted: boolean): Promise<CompletionVerification>;
  completeCourse(userId: string, slug: string, version: string, projectAccepted: boolean): Promise<CompletionVerification>;
  issueCertificate(i: { userId: string; slug: string; version: string; name: string; namePublic: boolean; skills: Array<{ skill: string; basis: "assessed" | "covered" }>; projectAccepted: boolean }): Promise<{ certificateId: string; created: boolean; status: string }>;
  certificate(userId: string, slug: string, version: string): Promise<CertificateRow | null>;
  certificates(userId: string): Promise<CertificateRow[]>;
  setConsent(userId: string, certificateId: string, namePublic: boolean): Promise<boolean>;
  revoke(certificateId: string, reason: string, actor: string): Promise<void>;
  lookup(certificateId: string): Promise<LookupRow | null>;
}

export interface EvidenceChange {
  skill: string;
  kind: EvidenceIntent["kind"];
  /** true when this call wrote a new ledger row, false when the same evidence already existed */
  recorded: boolean;
  before: Level;
  after: Level;
}

/** Writes evidence through the ledger and reports what changed. The default implementation is src/lib/learn/career-hook.ts. */
export interface EvidenceRecorder {
  record(userId: string, intents: EvidenceIntent[]): Promise<EvidenceChange[]>;
}
