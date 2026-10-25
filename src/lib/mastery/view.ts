import { COURSE_TASK_NOT_PROVEN } from "@/domain/mastery/course-tasks";
import { NOT_PROVEN, type Authority, type Outcome } from "@/domain/mastery/policy";
import type { CheckResult } from "@/domain/mastery/rubric";
import { latestDecision, type EvaluationRow, type SubmissionRow } from "./store";
import type { LoadedTask } from "./service";
import type { TaskKind } from "@/domain/mastery/tasks";

/** Read-only, learner-safe projection of a submission's stored evaluation. Never exposes reviewer identity, raw proposals or answer keys. */
export interface SubmissionView {
  id: string;
  taskKind: TaskKind;
  taskId: string;
  title: string;
  revisionNo: number;
  submittedAt: string;
  status: Outcome | "evaluating";
  authority: Authority | null;
  score: number | null;
  reasons: string[];
  checks: Array<{ id: string; label: string; required: boolean; independent: boolean; passed: boolean; detail: string }>;
  judged: Array<{ id: string; label: string; descriptor: string; score: number | null; feedback: string | null }>;
  reviewerNote: string | null;
  humanReviewRequested: boolean;
  canResubmit: boolean;
  canRequestReview: boolean;
  links: string[];
  hasFile: boolean;
  notProven: readonly string[];
}

export function viewSubmission(task: LoadedTask, sub: SubmissionRow, evals: EvaluationRow[]): SubmissionView {
  const det = evals.find((e) => e.evaluatorType === "deterministic");
  const ai = evals.find((e) => e.evaluatorType === "ai_proposal");
  const reviewer = [...evals].reverse().find((e) => e.evaluatorType === "reviewer");
  const d = latestDecision(evals);
  const checks = ((det?.criteria.checks ?? []) as CheckResult[]).map(({ id, label, required, independent, passed, detail }) => ({ id, label, required, independent, passed, detail }));
  const aiScores = (ai?.criteria.scores ?? {}) as Record<string, number>;
  const rScores = (reviewer?.criteria.scores ?? {}) as Record<string, number>;
  const aiFeedback = (ai?.feedback ?? {}) as Record<string, string>;
  const fb = (d?.feedback ?? {}) as { reasons?: string[]; reviewerNote?: string | null };
  const status = d?.outcome ?? "evaluating";
  return {
    id: sub.id,
    taskKind: sub.taskKind,
    taskId: sub.taskId,
    title: task.title,
    revisionNo: sub.revisionNo,
    submittedAt: sub.createdAt,
    status,
    authority: d?.authority ?? null,
    score: d?.score ?? null,
    reasons: fb.reasons ?? [],
    checks,
    judged: task.rubric.judged.map((j) => ({ id: j.id, label: j.label, descriptor: j.descriptor, score: rScores[j.id] ?? aiScores[j.id] ?? null, feedback: aiFeedback[j.id] ?? null })),
    reviewerNote: fb.reviewerNote ?? null,
    humanReviewRequested: evals.some((e) => e.evaluatorType === "review_request"),
    canResubmit: !task.retired && (status === "needs_revision" || status === "rejected"),
    canRequestReview: !task.retired && status === "needs_revision" && det?.hardPassed === true && !!ai && !evals.some((e) => e.evaluatorType === "review_request"),
    links: sub.links,
    hasFile: sub.filePath !== null,
    notProven: task.course ? [...NOT_PROVEN, ...COURSE_TASK_NOT_PROVEN] : NOT_PROVEN,
  };
}
