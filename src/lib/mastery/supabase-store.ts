import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import { RateLimited, ResubmissionBlocked, type EvaluationRow, type MasteryStore, type NewEvaluation, type NewSubmission, type SubmissionRow } from "./store";

/** Service-role implementation of MasteryStore (migrations 0055-0058). Server only. */

const subRow = (r: Record<string, unknown>): SubmissionRow => ({
  id: r.id as string,
  userId: r.user_id as string,
  taskKind: r.task_kind as SubmissionRow["taskKind"],
  taskId: r.task_id as string,
  taskVersion: r.task_version as string,
  revisionNo: r.revision_no as number,
  parentId: (r.parent_id as string | null) ?? null,
  content: (r.content ?? {}) as Record<string, unknown>,
  links: (r.links as string[] | null) ?? [],
  filePath: (r.file_path as string | null) ?? null,
  fileMime: (r.file_mime as string | null) ?? null,
  fileSize: (r.file_size as number | null) ?? null,
  createdAt: r.created_at as string,
});

const evalRow = (r: Record<string, unknown>): EvaluationRow => ({
  id: r.id as string,
  submissionId: r.submission_id as string,
  userId: r.user_id as string,
  evaluatorType: r.evaluator_type as EvaluationRow["evaluatorType"],
  evaluatorRef: (r.evaluator_ref as string | null) ?? null,
  reviewerId: (r.reviewer_id as string | null) ?? null,
  rubricId: r.rubric_id as string,
  rubricVersion: r.rubric_version as string,
  criteria: (r.criteria ?? {}) as Record<string, unknown>,
  hardPassed: (r.hard_passed as boolean | null) ?? null,
  independentPassed: (r.independent_passed as boolean | null) ?? null,
  verdict: (r.verdict as EvaluationRow["verdict"]) ?? null,
  outcome: (r.outcome as EvaluationRow["outcome"]) ?? null,
  authority: (r.authority as EvaluationRow["authority"]) ?? null,
  score: r.score === null || r.score === undefined ? null : Number(r.score),
  feedback: (r.feedback ?? {}) as Record<string, unknown>,
  createdAt: r.created_at as string,
});

export function supabaseMasteryStore(db: SupabaseClient = adminDb()): MasteryStore {
  return {
    async createSubmission(i: NewSubmission) {
      const { data, error } = await db.rpc("mastery_create_submission", {
        p_user: i.userId, p_kind: i.taskKind, p_task: i.taskId, p_version: i.taskVersion, p_content: i.content, p_links: i.links,
        p_file_path: i.filePath, p_file_mime: i.fileMime, p_file_size: i.fileSize,
      });
      if (error) {
        if (error.message.includes("resubmission_blocked")) throw new ResubmissionBlocked(error.message.replace(/^.*resubmission_blocked:\s*/, ""));
        if (error.message.includes("rate_limited")) throw new RateLimited(error.message.replace(/^.*rate_limited:\s*/, ""));
        throw new Error(`submission write failed: ${error.message}`);
      }
      const r = (data as Array<{ id: string; created: boolean }>)[0];
      const { data: row, error: e2 } = await db.from("mastery_submissions").select("*").eq("id", r.id).single();
      if (e2) throw new Error(`submission read failed: ${e2.message}`);
      return { row: subRow(row), created: r.created };
    },
    async getSubmission(id) {
      const { data, error } = await db.from("mastery_submissions").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? subRow(data) : null;
    },
    async listSubmissions(userId, limit = 100) {
      const { data, error } = await db.from("mastery_submissions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []).map(subRow);
    },
    async listEvaluations(submissionId) {
      const { data, error } = await db.from("mastery_evaluations").select("*").eq("submission_id", submissionId).order("created_at", { ascending: true }).order("id", { ascending: true });
      if (error) throw new Error(error.message);
      return (data ?? []).map(evalRow);
    },
    async addEvaluation(n: NewEvaluation) {
      const { data, error } = await db
        .from("mastery_evaluations")
        .insert({
          submission_id: n.submissionId, user_id: n.userId, evaluator_type: n.evaluatorType, evaluator_ref: n.evaluatorRef, reviewer_id: n.reviewerId, rubric_id: n.rubricId, rubric_version: n.rubricVersion,
          criteria: n.criteria, hard_passed: n.hardPassed, independent_passed: n.independentPassed, verdict: n.verdict, outcome: n.outcome, authority: n.authority, score: n.score, feedback: n.feedback,
        })
        .select("*")
        .single();
      if (error) throw new Error(`evaluation write failed: ${error.message}`);
      return evalRow(data);
    },
    async pendingReview(limit = 50) {
      const { data, error } = await db.from("mastery_review_queue").select("submission_id").order("queued_at", { ascending: true }).limit(limit);
      if (error) throw new Error(error.message);
      const ids = (data ?? []).map((r) => r.submission_id as string);
      if (!ids.length) return [];
      const { data: rows, error: e2 } = await db.from("mastery_submissions").select("*").in("id", ids);
      if (e2) throw new Error(e2.message);
      const by = new Map((rows ?? []).map((r) => [r.id as string, subRow(r)]));
      return ids.map((id) => by.get(id)).filter((x): x is SubmissionRow => !!x);
    },
    async countAttemptsSince(userId, assessmentId, sinceIso) {
      const { count, error } = await db.from("mastery_assessment_attempts").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("assessment_id", assessmentId).gte("created_at", sinceIso);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async recordAttempt(a) {
      if (a.maxPerDay !== undefined) {
        // One function call counts and inserts under a per-learner lock (migration 0105), so parallel requests cannot all pass the count.
        const { data, error } = await db.rpc("mastery_record_attempt", { p_user: a.userId, p_assessment: a.assessmentId, p_version: a.assessmentVersion, p_answers: a.answers, p_results: a.results, p_score: a.score, p_threshold: a.threshold, p_passed: a.passed, p_max_per_day: a.maxPerDay });
        if (error) {
          if (error.message.includes("rate_limited")) throw new RateLimited(error.message.replace(/^.*rate_limited:\s*/, ""));
          throw new Error(`attempt write failed: ${error.message}`);
        }
        return data as string;
      }
      const { data, error } = await db
        .from("mastery_assessment_attempts")
        .insert({ user_id: a.userId, assessment_id: a.assessmentId, assessment_version: a.assessmentVersion, answers: a.answers, results: a.results, score: a.score, threshold: a.threshold, passed: a.passed })
        .select("id")
        .single();
      if (error) throw new Error(`attempt write failed: ${error.message}`);
      return data.id as string;
    },
  };
}
