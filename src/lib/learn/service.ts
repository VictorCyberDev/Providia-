import { createHash } from "node:crypto";
import type { Course } from "@/domain/learn/course";
import {
  MAX_ASSESSMENT_ATTEMPTS_PER_DAY,
  assessmentEvidenceIntents,
  certificateSkills,
  evaluateCompletion,
  gradeAssessment,
  itemOrder,
  lessonEvidenceIntents,
  serveItems,
  type AssessmentResult,
  type CompletionState,
  type ServedItem,
} from "@/domain/learn/completion";
import { courseProgress, flattenLessons, resumeTarget, scoreCheckpoint, type CourseProgress, type FlatLesson } from "@/domain/learn/progress";
import { LearnError, type AttemptRow, type CertificateRow, type CourseVersionSnapshot, type StoredLessonRow, type EvidenceChange, type EvidenceRecorder, type LearnStore } from "./types";

/**
 * Orchestration of Learn. Every decision (checkpoint scoring, assessment grading, completion, certificate eligibility, which
 * evidence to record) is made here from the server's own course file and tables. Nothing the browser sends is believed except
 * the answers it chose. Persistence and the evidence ledger are injected so the rules can be tested without a database.
 */
export interface LearnDeps {
  store: LearnStore;
  evidence: EvidenceRecorder;
  /** undefined = could not be determined (counts as not accepted). */
  projectAccepted(userId: string, slug: string, version: string): Promise<boolean | undefined>;
  newSeed(): string;
}

export const contentHash = (course: Course): string => createHash("sha256").update(JSON.stringify(course)).digest("hex");

export function snapshotOf(course: Course): CourseVersionSnapshot {
  return {
    slug: course.slug,
    version: course.version,
    contentHash: contentHash(course),
    title: course.title,
    lessonIds: flattenLessons(course).map((l) => l.id),
    skills: course.skills.map((s) => s.skill),
    passMark: course.assessment.passMark,
    projectRequired: course.completion.projectRequired,
    itemCount: course.assessment.items.length,
  };
}

/** Registers the version snapshot (idempotent). Content that changed without a version bump is refused, never silently graded. */
export async function ensureVersion(deps: LearnDeps, course: Course): Promise<void> {
  const ok = await deps.store.registerVersion(snapshotOf(course));
  if (!ok) throw new LearnError("version-drift", `Course ${course.slug} ${course.version} changed without a new version number, so progress is paused until the version is bumped.`);
}

async function recordSafely(deps: LearnDeps, userId: string, intents: Parameters<EvidenceRecorder["record"]>[1]): Promise<EvidenceChange[]> {
  if (!intents.length) return [];
  try {
    return await deps.evidence.record(userId, intents);
  } catch {
    // The ledger write is idempotent and is retried on the next lesson or assessment event. Progress itself is already stored.
    return [];
  }
}

// ---------------------------------------------------------------- checkpoints

export interface CheckpointQuestionView {
  index: number;
  chosen: number | null;
  correct: boolean;
  /** Present only once the lesson is passed, or for a question answered correctly: the key is never handed out for retry-harvesting. */
  answer?: number;
  explanation?: string;
}

export interface CheckpointOutcome {
  passed: boolean;
  thisAttemptPassed: boolean;
  correct: number;
  total: number;
  attempts: number;
  questions: CheckpointQuestionView[];
  progress: CourseProgress;
  next: FlatLesson | null;
  evidence: EvidenceChange[];
}

export function checkpointViews(course: Course, lessonId: string, answers: Array<{ chosen: number | null; correct: boolean }>, lessonPassed: boolean): CheckpointQuestionView[] {
  const lesson = flattenLessons(course).some((l) => l.id === lessonId) ? course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId) : undefined;
  if (!lesson) return [];
  return lesson.checkpoint.map((q, index) => {
    const a = answers[index];
    const correct = a?.correct === true;
    const reveal = lessonPassed || correct;
    return { index, chosen: a?.chosen ?? null, correct, ...(reveal ? { answer: q.answer, explanation: q.explanation } : {}) };
  });
}

export async function submitCheckpoint(deps: LearnDeps, i: { userId: string; course: Course; lessonId: string; answers: unknown }): Promise<CheckpointOutcome> {
  const lesson = i.course.modules.flatMap((m) => m.lessons).find((l) => l.id === i.lessonId);
  if (!lesson) throw new LearnError("unknown-lesson", "That lesson is not part of this course.");
  const scored = scoreCheckpoint(lesson, i.answers);
  if (!scored.ok) throw new LearnError("bad-answers", "Answer every question you can, one choice each.");
  await ensureVersion(deps, i.course);
  const stored = scored.perQuestion.map((q) => ({ chosen: q.chosen, correct: q.correct }));
  const rec = await deps.store.recordCheckpoint({ userId: i.userId, slug: i.course.slug, version: i.course.version, lessonId: i.lessonId, correct: scored.correct, total: scored.total, answers: stored });
  const rows = await deps.store.lessonRows(i.userId, i.course.slug, i.course.version);
  const progress = courseProgress(i.course, rows);
  const evidence = rec.passed ? await recordSafely(deps, i.userId, lessonEvidenceIntents(i.course, progress)) : [];
  return {
    passed: rec.passed,
    thisAttemptPassed: rec.thisAttemptPassed,
    correct: scored.correct,
    total: scored.total,
    attempts: rec.attempts,
    questions: checkpointViews(i.course, i.lessonId, stored, rec.passed),
    progress,
    next: resumeTarget(i.course, progress, i.lessonId),
    evidence,
  };
}

// ---------------------------------------------------------------- assessment

export interface AssessmentStart {
  attemptId: string;
  reused: boolean;
  items: ServedItem[];
}

export async function startAssessment(deps: LearnDeps, i: { userId: string; course: Course }): Promise<AssessmentStart> {
  await ensureVersion(deps, i.course);
  const seed = deps.newSeed();
  const started = await deps.store.startAttempt({ userId: i.userId, slug: i.course.slug, version: i.course.version, seed, itemIds: itemOrder(i.course, seed), maxPerDay: MAX_ASSESSMENT_ATTEMPTS_PER_DAY });
  return { attemptId: started.attemptId, reused: started.reused, items: serveItems(i.course, started.seed, started.itemIds) };
}

/** The open attempt's items without any key (null when there is no open attempt for this version). */
export async function openAttemptItems(deps: LearnDeps, userId: string, course: Course): Promise<{ attemptId: string; items: ServedItem[]; startedAt: string } | null> {
  const open = (await deps.store.attempts(userId, course.slug, course.version)).find((a) => a.status === "open");
  if (!open) return null;
  return { attemptId: open.id, startedAt: open.startedAt, items: serveItems(course, open.seed, open.itemIds) };
}

export interface AssessmentOutcome {
  result: Extract<AssessmentResult, { ok: true }>;
  recorded: { correct: number; total: number; score: number; passed: boolean };
  evidence: EvidenceChange[];
  completion: { complete: boolean; certificateEligible: boolean };
}

export async function submitAssessment(deps: LearnDeps, i: { userId: string; course: Course; attemptId: string; answers: unknown }): Promise<AssessmentOutcome> {
  const attempt = await deps.store.attempt(i.userId, i.attemptId);
  if (!attempt || attempt.slug !== i.course.slug) throw new LearnError("attempt-not-found", "Attempt not found.");
  if (attempt.status !== "open") throw new LearnError("attempt-not-open", "This attempt has already been graded.");
  if (attempt.version !== i.course.version) throw new LearnError("stale-attempt", "This course was updated after you started. Start a new attempt on the current version.");
  await ensureVersion(deps, i.course);
  const result = gradeAssessment(i.course, attempt.seed, attempt.itemIds, i.answers);
  if (!result.ok) throw new LearnError("bad-answers", "The submitted answers do not match this attempt.");
  const recorded = await deps.store.gradeAttempt({
    userId: i.userId,
    attemptId: attempt.id,
    rows: result.items.map((g) => ({ item_id: g.id, skill: g.skill, choice: g.chosen, correct: g.correct })),
    skillScores: result.skills,
  });
  const intents = [...assessmentEvidenceIntents(i.course, result)];
  // Heal a ledger write that failed earlier: lesson evidence is idempotent and only produced once every lesson is passed.
  const rows = await deps.store.lessonRows(i.userId, i.course.slug, i.course.version);
  intents.push(...lessonEvidenceIntents(i.course, courseProgress(i.course, rows)));
  const evidence = await recordSafely(deps, i.userId, intents);
  const projectAccepted = await safeProject(deps, i.userId, i.course);
  const verification = await deps.store.completeCourse(i.userId, i.course.slug, i.course.version, projectAccepted === true);
  return { result, recorded, evidence, completion: { complete: verification.complete, certificateEligible: verification.complete } };
}

async function safeProject(deps: LearnDeps, userId: string, course: Course): Promise<boolean | undefined> {
  if (!course.completion.projectRequired) return false;
  try {
    return await deps.projectAccepted(userId, course.slug, course.version);
  } catch {
    return undefined;
  }
}

/** A graded attempt rebuilt for review. Only when the stored attempt is for this exact version; otherwise null. */
export function reviewAttempt(course: Course, attempt: AttemptRow): Extract<AssessmentResult, { ok: true }> | null {
  if (attempt.status !== "graded" || attempt.version !== course.version) return null;
  const r = gradeAssessment(course, attempt.seed, attempt.itemIds, attempt.answers);
  return r.ok ? r : null;
}

export function attemptsLeftToday(attempts: AttemptRow[], now = Date.now()): number {
  const used = attempts.filter((a) => now - Date.parse(a.startedAt) < 24 * 3600 * 1000).length;
  return Math.max(0, MAX_ASSESSMENT_ATTEMPTS_PER_DAY - used);
}

// ---------------------------------------------------------------- course status, completion, certificates

/**
 * Records the completion row (learn_course_completions) when, and only when, the database re-verifies every requirement from its own tables.
 * Called after an assessment (completeCourse), when a reviewer accepts a course project (the review route), and as a heal on read. The database
 * function is idempotent. Never throws: the work it follows is already stored. Returns whether the course is complete.
 */
export async function recordCompletionIfComplete(deps: LearnDeps, userId: string, course: Course): Promise<boolean> {
  try {
    const projectAccepted = await safeProject(deps, userId, course);
    return (await deps.store.completeCourse(userId, course.slug, course.version, projectAccepted === true)).complete;
  } catch {
    return false;
  }
}

export interface CourseStatus {
  progress: CourseProgress;
  resume: FlatLesson | null;
  enrolled: boolean;
  lastLessonId: string | null;
  bestAssessmentScore: number | null;
  completion: CompletionState;
  projectAccepted: boolean | undefined;
  certificate: CertificateRow | null;
  attempts: AttemptRow[];
  /** Stored lesson rows, including what the learner chose on their last checkpoint attempt. */
  rows: StoredLessonRow[];
}

export async function courseStatus(deps: LearnDeps, userId: string, course: Course): Promise<CourseStatus> {
  const [rows, enrollment, attempts, certificate] = await Promise.all([
    deps.store.lessonRows(userId, course.slug, course.version),
    deps.store.enrollment(userId, course.slug, course.version),
    deps.store.attempts(userId, course.slug, course.version),
    deps.store.certificate(userId, course.slug, course.version),
  ]);
  const progress = courseProgress(course, rows);
  // Scores come from stored per-item results re-derived with the key, so a stray score column never decides anything.
  const graded = attempts.filter((a) => a.status === "graded" && a.version === course.version);
  const scores = graded.map((a) => reviewAttempt(course, a)?.score).filter((s): s is number => typeof s === "number");
  const bestAssessmentScore = scores.length ? Math.max(...scores) : null;
  const projectAccepted = await safeProject(deps, userId, course);
  const completion = evaluateCompletion(course, { lessonsPassed: Object.keys(progress.states).filter((k) => progress.states[k] === "passed"), bestAssessmentScore, projectAccepted });
  // Heal: a course whose project is accepted AFTER the assessment (always, for a project-required course: a person reviews it) would otherwise have no
  // completion row until a certificate is issued, and the Twin and the Launch NBA would keep saying "take the assessment". Idempotent; never throws.
  if (completion.complete && !certificate) await recordCompletionIfComplete(deps, userId, course);
  return { progress, resume: resumeTarget(course, progress, enrollment?.lastLessonId), enrolled: !!enrollment, lastLessonId: enrollment?.lastLessonId ?? null, bestAssessmentScore, completion, projectAccepted, certificate, attempts, rows };
}

const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M}\p{N} .,'’-]{1,79}$/u;
/** A certificate name: 2 to 80 characters of letters, marks, digits, spaces and . , ' ’ - with whitespace collapsed. Null when unusable. */
export function normaliseLearnerName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const n = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return NAME_RE.test(n) ? n : null;
}

export async function issueCertificate(deps: LearnDeps, i: { userId: string; course: Course; name: unknown; namePublic: boolean }): Promise<{ certificateId: string; created: boolean; status: string }> {
  const name = normaliseLearnerName(i.name);
  if (!name) throw new LearnError("bad-name", "Enter your name as you want it on the certificate (2 to 80 letters).");
  await ensureVersion(deps, i.course);
  const projectAccepted = (await safeProject(deps, i.userId, i.course)) === true;
  const v = await deps.store.verifyCompletion(i.userId, i.course.slug, i.course.version, projectAccepted);
  if (!v.complete) throw new LearnError("not-complete", "The completion requirements for this course version are not all satisfied yet.");
  const best = v.bestAttemptId ? await deps.store.attempt(i.userId, v.bestAttemptId) : null;
  const skills = certificateSkills(i.course, best?.skillScores ?? []);
  return deps.store.issueCertificate({ userId: i.userId, slug: i.course.slug, version: i.course.version, name, namePublic: i.namePublic === true, skills, projectAccepted });
}
