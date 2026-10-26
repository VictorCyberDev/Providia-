import { createHash, randomUUID } from "node:crypto";
import { latestDecision, RateLimited, ResubmissionBlocked, type EvaluationRow, type MasteryStore, type NewEvaluation, type NewSubmission, type SubmissionRow } from "./store";

/**
 * In-memory MasteryStore used by tests. It re-implements the database's integrity rules (migration 0056) so the service
 * is exercised against the same constraints: accepted decisions need the signals the policy requires, reviewers cannot
 * be the owner, accepted is final, resubmission rules, replay-safe creation. The SQL tests prove the real database enforces them.
 */
export class MemoryMasteryStore implements MasteryStore {
  subs: SubmissionRow[] = [];
  evals: EvaluationRow[] = [];
  attempts: Array<{ id: string; userId: string; assessmentId: string; passed: boolean; score: number; at: number }> = [];
  /** Test clock for attempt-rate limiting. */
  nowMs = Date.UTC(2026, 9, 25, 12);
  private tick = 0;
  private stamp() {
    return new Date(Date.UTC(2026, 9, 25, 0, 0, this.tick++)).toISOString();
  }

  async createSubmission(i: NewSubmission) {
    const hash = createHash("sha256").update(JSON.stringify([i.content, i.links, i.filePath])).digest("hex");
    const mine = this.subs.filter((s) => s.userId === i.userId && s.taskKind === i.taskKind && s.taskId === i.taskId);
    const same = mine.find((s) => createHash("sha256").update(JSON.stringify([s.content, s.links, s.filePath])).digest("hex") === hash);
    if (same) return { row: same, created: false };
    const prev = [...mine].sort((a, b) => b.revisionNo - a.revisionNo)[0];
    if (prev) {
      const d = latestDecision(this.evals.filter((e) => e.submissionId === prev.id));
      if (!d) throw new ResubmissionBlocked("the previous revision is still being evaluated");
      if (d.outcome === "accepted") throw new ResubmissionBlocked("this work was already accepted");
      if (d.outcome === "pending_review") throw new ResubmissionBlocked("this work is waiting for a human review");
    }
    const row: SubmissionRow = { id: randomUUID(), ...i, revisionNo: (prev?.revisionNo ?? 0) + 1, parentId: prev?.id ?? null, createdAt: this.stamp() };
    this.subs.push(row);
    return { row, created: true };
  }
  async getSubmission(id: string) {
    return this.subs.find((s) => s.id === id) ?? null;
  }
  async listSubmissions(userId: string) {
    return this.subs.filter((s) => s.userId === userId);
  }
  async listEvaluations(submissionId: string) {
    return this.evals.filter((e) => e.submissionId === submissionId);
  }
  async pendingReview() {
    return this.subs.filter((s) => latestDecision(this.evals.filter((e) => e.submissionId === s.id))?.outcome === "pending_review");
  }
  async addEvaluation(n: NewEvaluation) {
    const s = this.subs.find((x) => x.id === n.submissionId);
    if (!s) throw new Error("unknown submission");
    if (n.userId !== s.userId) throw new Error("evaluation user must be the submission owner");
    const mine = this.evals.filter((e) => e.submissionId === n.submissionId);
    if (n.evaluatorType === "deterministic" && mine.some((e) => e.evaluatorType === "deterministic")) throw new Error("unique_violation: one deterministic row");
    if (n.evaluatorType === "reviewer" && (!n.reviewerId || n.reviewerId === s.userId)) throw new Error("a learner cannot review their own work");
    if (n.evaluatorType === "decision") {
      if (mine.some((e) => e.evaluatorType === "decision" && e.outcome === "accepted")) throw new Error("an accepted decision is final");
      if ((n.outcome === "accepted") !== (n.authority !== null)) throw new Error("check_violation: authority iff accepted");
      if (n.outcome === "accepted") {
        const det = mine.find((e) => e.evaluatorType === "deterministic");
        if (!det || det.hardPassed !== true) throw new Error("cannot accept: hard checks have not passed");
        if (n.authority === "reviewer" && !mine.some((e) => e.evaluatorType === "reviewer" && e.verdict === "approve" && e.reviewerId && e.reviewerId !== s.userId)) throw new Error("cannot accept with reviewer authority without a reviewer approval");
        if (n.authority === "rubric" && det.independentPassed !== true) throw new Error("cannot accept with rubric authority without an independent artifact check");
      }
    }
    const row: EvaluationRow = { id: randomUUID(), createdAt: this.stamp(), ...n };
    this.evals.push(row);
    return row;
  }
  async countAttemptsSince(userId: string, assessmentId: string, sinceIso: string) {
    return this.attempts.filter((a) => a.userId === userId && a.assessmentId === assessmentId && a.at >= Date.parse(sinceIso)).length;
  }
  async recordAttempt(a: { userId: string; assessmentId: string; score: number; passed: boolean; maxPerDay?: number }) {
    // Same contract as the database function: the count and the insert are one step, so parallel callers cannot all pass the count.
    if (a.maxPerDay !== undefined && this.attempts.filter((x) => x.userId === a.userId && x.assessmentId === a.assessmentId && x.at > this.nowMs - 86_400_000).length >= a.maxPerDay) throw new RateLimited("assessment attempt limit reached, try again later");
    const id = randomUUID();
    this.attempts.push({ id, userId: a.userId, assessmentId: a.assessmentId, passed: a.passed, score: a.score, at: this.nowMs });
    return id;
  }
}
