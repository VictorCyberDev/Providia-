import { decide, NOT_PROVEN, sanitizeScores, type Authority, type Outcome } from "@/domain/mastery/policy";
import { isSafeHttpsUrl, runChecks, type CheckResult, type Rubric } from "@/domain/mastery/rubric";
import { scoreAssessment, type AssessmentDef, type AssessmentResult } from "@/domain/mastery/scorer";
import type { TaskKind } from "@/domain/mastery/tasks";
import type { RecordEvidenceInput } from "@/lib/career/evidence-server";
import { proposeJudgement, type JudgeProvider } from "./judge";
import { latestDecision, RateLimited, ResubmissionBlocked, type EvaluationRow, type MasteryStore, type SubmissionRow } from "./store";

/**
 * Mastery orchestration. Evidence is written ONLY here, ONLY through the injected recorder (production: recordEvidence
 * in src/lib/career/evidence-server.ts), and ONLY after a stored policy decision says `accepted`. Every collaborator is
 * injected so tests run the real policy against a fake AI and an in-memory store.
 */

export interface MasteryDeps {
  store: MasteryStore;
  record: (i: RecordEvidenceInput) => Promise<boolean>;
  judge: JudgeProvider | null;
  /** Called after evidence changed so the career domain can recompute readiness. Failures are swallowed: evidence is already stored. */
  onEvidenceChanged?: (userId: string, skills: string[]) => void | Promise<void>;
}

export interface LoadedTask {
  kind: TaskKind;
  id: string;
  version: string;
  title: string;
  skills: string[];
  rubric: Rubric;
  /** Course tasks only: the course and version the task was built from. Recorded on the evidence rows. */
  course?: { slug: string; version: string };
  /** True for a display-only stand-in for a task whose course version has been replaced. Never evaluated. */
  retired?: boolean;
}

export class MasteryError extends Error {
  constructor(public code: "bad_input" | "too_large" | "blocked" | "not_found" | "forbidden" | "conflict" | "rate_limited", message: string) {
    super(message);
  }
}

export interface Verdict {
  submissionId: string;
  revisionNo: number;
  created: boolean;
  outcome: Outcome;
  authority: Authority | null;
  score: number;
  reasons: string[];
  checks: Array<Pick<CheckResult, "id" | "label" | "required" | "independent" | "passed" | "detail">>;
  judged: Array<{ id: string; label: string; score: number | null; feedback: string | null }>;
  reviewerNote: string | null;
  evidenceRecorded: string[];
  notProven: readonly string[];
}

const MAX_CONTENT_CHARS = 55_000;

export interface SubmitInput { userId: string; task: LoadedTask; content: Record<string, unknown>; links?: unknown; file?: { path: string; mime: string; size: number } | null }

export async function submitWork(deps: MasteryDeps, input: SubmitInput): Promise<Verdict> {
  const { userId, task } = input;
  if (task.retired) throw new MasteryError("conflict", "this course version has been replaced; submit against the current version");
  if (JSON.stringify(input.content).length > MAX_CONTENT_CHARS) throw new MasteryError("too_large", "submission is too large");
  if (Object.keys(input.content).length === 0 && !input.file) throw new MasteryError("bad_input", "nothing to submit");
  const links = Array.isArray(input.links) ? input.links : [];
  if (links.length > 10 || !links.every((l) => typeof l === "string" && isSafeHttpsUrl(l))) throw new MasteryError("bad_input", "links must be public https URLs (at most 10)");
  if (input.file && !input.file.path.startsWith(`${userId}/`)) throw new MasteryError("forbidden", "file does not belong to you");
  let created: { row: SubmissionRow; created: boolean };
  try {
    created = await deps.store.createSubmission({
      userId,
      taskKind: task.kind,
      taskId: task.id,
      taskVersion: task.version,
      content: input.content,
      links: links as string[],
      filePath: input.file?.path ?? null,
      fileMime: input.file?.mime ?? null,
      fileSize: input.file?.size ?? null,
    });
  } catch (e) {
    if (e instanceof ResubmissionBlocked) throw new MasteryError("blocked", e.message);
    if (e instanceof RateLimited) throw new MasteryError("rate_limited", e.message);
    throw e;
  }
  return { ...(await evaluateSubmission(deps, task, created.row)), created: created.created };
}

/** Fill in whatever evaluation steps are missing, recompute the decision from stored rows, and record evidence if accepted. Idempotent. */
export async function evaluateSubmission(deps: MasteryDeps, task: LoadedTask, sub: SubmissionRow): Promise<Verdict> {
  if (task.retired) throw new MasteryError("conflict", "this course version has been replaced; the work cannot be evaluated against it");
  let evals = await deps.store.listEvaluations(sub.id);
  const base = { submissionId: sub.id, userId: sub.userId, rubricId: task.rubric.id, rubricVersion: task.rubric.version };
  let det = evals.find((e) => e.evaluatorType === "deterministic");
  if (!det) {
    // `links` and `hasFile` are set by the server after the spread so a learner cannot forge them inside their content.
    const checks = runChecks(task.rubric, { ...sub.content, links: sub.links, hasFile: sub.filePath !== null });
    const hard = checks.filter((c) => c.required);
    const ind = checks.filter((c) => c.independent);
    det = await deps.store.addEvaluation({
      ...base, evaluatorType: "deterministic", evaluatorRef: "server-rubric", reviewerId: null, criteria: { checks }, hardPassed: hard.length > 0 && hard.every((c) => c.passed),
      independentPassed: ind.length > 0 && ind.every((c) => c.passed), verdict: null, outcome: null, authority: null, score: null, feedback: {},
    });
    evals = [...evals, det];
  }
  if (det.rubricVersion !== task.rubric.version) throw new MasteryError("conflict", "this task was updated after the submission; it must be resubmitted");
  const checks = (det.criteria.checks ?? []) as CheckResult[];

  let ai = evals.find((e) => e.evaluatorType === "ai_proposal");
  if (!ai && det.hardPassed === true && task.rubric.judged.length > 0) {
    const p = await proposeJudgement(deps.judge, task.rubric, task.title, sub.content);
    ai = await deps.store.addEvaluation({
      ...base, evaluatorType: "ai_proposal", evaluatorRef: p?.provider ?? "unavailable", reviewerId: null, criteria: { scores: p?.scores ?? {} }, hardPassed: null, independentPassed: null,
      verdict: null, outcome: null, authority: null, score: null, feedback: p?.feedback ?? {},
    });
    evals = [...evals, ai];
  }
  return decideAndRecord(deps, task, sub, evals, checks);
}

async function decideAndRecord(deps: MasteryDeps, task: LoadedTask, sub: SubmissionRow, evals: EvaluationRow[], checks: CheckResult[]): Promise<Verdict> {
  const reviewerRow = [...evals].reverse().find((e) => e.evaluatorType === "reviewer");
  const ai = evals.find((e) => e.evaluatorType === "ai_proposal");
  const d = decide({
    rubric: task.rubric,
    submitterId: sub.userId,
    checks,
    aiProposal: ai ? ((ai.criteria.scores ?? {}) as Record<string, number>) : null,
    reviewer: reviewerRow && reviewerRow.reviewerId && reviewerRow.verdict ? { reviewerId: reviewerRow.reviewerId, decision: reviewerRow.verdict, scores: (reviewerRow.criteria.scores ?? {}) as Record<string, number> } : null,
    reviewRequested: evals.some((e) => e.evaluatorType === "review_request"),
  });
  const aiFeedback = (ai?.feedback ?? {}) as Record<string, string>;
  const reviewerNote = typeof reviewerRow?.feedback.note === "string" ? reviewerRow.feedback.note : null;
  const last = latestDecision(evals);
  let decisionRow = last;
  if (!last || last.outcome !== d.outcome || last.authority !== d.authority || last.score !== d.score) {
    decisionRow = await deps.store.addEvaluation({
      submissionId: sub.id, userId: sub.userId, rubricId: task.rubric.id, rubricVersion: task.rubric.version, evaluatorType: "decision", evaluatorRef: "policy@1", reviewerId: null,
      criteria: { reasons: d.reasons }, hardPassed: d.hardPassed, independentPassed: d.independentPassed, verdict: null, outcome: d.outcome, authority: d.authority, score: d.score,
      feedback: { reasons: d.reasons, ai: aiFeedback, reviewerNote },
    });
  }
  const recorded: string[] = [];
  if (decisionRow?.outcome === "accepted" && decisionRow.authority) {
    // Idempotent: replays and healing after a crash between the decision and the write return false, never a duplicate row.
    for (const skill of task.skills) {
      const wrote = await deps.record({
        userId: sub.userId,
        skill,
        kind: task.kind === "project" || task.kind === "course_project" ? "project_accepted" : "simulation_passed",
        authority: decisionRow.authority,
        sourceRef: `submission:${sub.id}`,
        ...(task.course ? { courseSlug: task.course.slug, courseVersion: task.course.version } : {}),
        score: decisionRow.score ?? undefined,
        metadata: { task: task.id, taskKind: task.kind, taskVersion: task.version, rubric: task.rubric.version, revision: sub.revisionNo, decidedBy: decisionRow.authority },
      });
      if (wrote) recorded.push(skill);
    }
    if (recorded.length && deps.onEvidenceChanged) {
      try {
        await deps.onEvidenceChanged(sub.userId, recorded);
      } catch {
        /* evidence is stored; readiness is recomputed on next read */
      }
    }
  }
  const scores = (ai?.criteria.scores ?? {}) as Record<string, number>;
  const rScores = reviewerRow ? sanitizeScores(task.rubric, reviewerRow.criteria.scores) : null;
  return {
    submissionId: sub.id,
    revisionNo: sub.revisionNo,
    created: true,
    outcome: d.outcome,
    authority: d.authority,
    score: d.score,
    reasons: d.reasons,
    checks: checks.map(({ id, label, required, independent, passed, detail }) => ({ id, label, required, independent, passed, detail })),
    judged: task.rubric.judged.map((j) => ({ id: j.id, label: j.label, score: rScores?.[j.id] ?? scores[j.id] ?? null, feedback: aiFeedback[j.id] ?? null })),
    reviewerNote,
    evidenceRecorded: recorded,
    notProven: NOT_PROVEN,
  };
}

export interface ReviewInput { reviewerId: string; submissionId: string; decision: "approve" | "revise" | "reject"; scores?: Record<string, number>; note?: string }

/** A human reviewer's verdict. Route handlers must already have passed the admin gate; the service still refuses self-review. */
export async function reviewSubmission(deps: MasteryDeps, task: LoadedTask, input: ReviewInput): Promise<Verdict> {
  if (task.retired) throw new MasteryError("conflict", "this course version has been replaced; the work cannot be reviewed against it");
  const sub = await deps.store.getSubmission(input.submissionId);
  if (!sub || sub.taskId !== task.id || sub.taskKind !== task.kind) throw new MasteryError("not_found", "submission not found");
  if (sub.userId === input.reviewerId) throw new MasteryError("forbidden", "you cannot review your own work");
  const evals = await deps.store.listEvaluations(sub.id);
  if (latestDecision(evals)?.outcome !== "pending_review") throw new MasteryError("conflict", "this submission is not waiting for review");
  const det = evals.find((e) => e.evaluatorType === "deterministic");
  if (!det || det.rubricVersion !== task.rubric.version) throw new MasteryError("conflict", "this task was updated after the submission");
  const note = (input.note ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 1000);
  if (input.decision !== "approve" && note.length < 10) throw new MasteryError("bad_input", "explain what the learner should change (at least 10 characters)");
  await deps.store.addEvaluation({
    submissionId: sub.id, userId: sub.userId, rubricId: task.rubric.id, rubricVersion: task.rubric.version, evaluatorType: "reviewer", evaluatorRef: "admin-review", reviewerId: input.reviewerId,
    criteria: { scores: sanitizeScores(task.rubric, input.scores ?? {}) }, hardPassed: null, independentPassed: null, verdict: input.decision, outcome: null, authority: null, score: null, feedback: { note },
  });
  return { ...(await evaluateSubmission(deps, task, sub)), created: false };
}

/** The learner asks a human to look at work an automated evaluation marked down. Only routes to a person; never raises a score. */
export async function requestHumanReview(deps: MasteryDeps, task: LoadedTask, userId: string, submissionId: string): Promise<Verdict> {
  if (task.retired) throw new MasteryError("conflict", "this course version has been replaced; a review cannot be requested against it");
  const sub = await deps.store.getSubmission(submissionId);
  if (!sub || sub.userId !== userId || sub.taskId !== task.id) throw new MasteryError("not_found", "submission not found");
  const evals = await deps.store.listEvaluations(sub.id);
  const det = evals.find((e) => e.evaluatorType === "deterministic");
  const d = latestDecision(evals);
  if (!det || det.hardPassed !== true || d?.outcome !== "needs_revision" || !evals.some((e) => e.evaluatorType === "ai_proposal")) throw new MasteryError("conflict", "a human review can be requested only when the required checks passed and the automated evaluation fell short");
  if (!evals.some((e) => e.evaluatorType === "review_request"))
    await deps.store.addEvaluation({ submissionId: sub.id, userId, rubricId: task.rubric.id, rubricVersion: task.rubric.version, evaluatorType: "review_request", evaluatorRef: "learner", reviewerId: null, criteria: {}, hardPassed: null, independentPassed: null, verdict: null, outcome: null, authority: null, score: null, feedback: {} });
  return { ...(await evaluateSubmission(deps, task, sub)), created: false };
}

// ---------- assessments ----------

export const ATTEMPTS_PER_DAY = 5;

export interface AttemptOutcome extends AssessmentResult {
  attemptId: string;
  evidenceRecorded: string[];
  /** Per-item feedback shown only after scoring. */
  explanations: Record<string, string>;
}

export async function attemptAssessment(deps: MasteryDeps, input: { userId: string; def: AssessmentDef; answers: Record<string, unknown>; now?: number }): Promise<AttemptOutcome> {
  const since = new Date((input.now ?? Date.now()) - 86_400_000).toISOString();
  if ((await deps.store.countAttemptsSince(input.userId, input.def.id, since)) >= ATTEMPTS_PER_DAY) throw new MasteryError("rate_limited", `at most ${ATTEMPTS_PER_DAY} attempts a day for each assessment`);
  const answers = input.answers && typeof input.answers === "object" && !Array.isArray(input.answers) ? input.answers : {};
  if (JSON.stringify(answers).length > 20_000) throw new MasteryError("too_large", "answers are too large");
  const result = scoreAssessment(input.def, answers);
  let attemptId: string;
  try {
    attemptId = await deps.store.recordAttempt({ userId: input.userId, assessmentId: input.def.id, assessmentVersion: input.def.version, answers, results: result.items, score: result.score, threshold: input.def.threshold, passed: result.passed, maxPerDay: ATTEMPTS_PER_DAY });
  } catch (e) {
    if (e instanceof RateLimited) throw new MasteryError("rate_limited", `at most ${ATTEMPTS_PER_DAY} attempts a day for each assessment`);
    throw e;
  }
  const recorded: string[] = [];
  if (result.passed) {
    for (const skill of input.def.skills) {
      if (await deps.record({ userId: input.userId, skill, kind: "assessment_passed", authority: "system", sourceRef: `assessment:${input.def.id}@${input.def.version}`, score: result.score, metadata: { assessment: input.def.id, version: input.def.version } })) recorded.push(skill);
    }
    if (recorded.length && deps.onEvidenceChanged) {
      try {
        await deps.onEvidenceChanged(input.userId, recorded);
      } catch {
        /* see above */
      }
    }
  }
  const wrong = new Set(result.items.filter((i) => !i.correct).map((i) => i.id));
  const explanations = Object.fromEntries(input.def.items.filter((i) => wrong.has(i.id) && i.explanation).map((i) => [i.id, i.explanation as string]));
  return { ...result, attemptId, evidenceRecorded: recorded, explanations };
}
