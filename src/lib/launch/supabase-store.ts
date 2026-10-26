import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import type { InterviewEvaluation } from "@/domain/launch/interview-eval";
import type { AiFeedback } from "@/domain/launch/interview-ai";
import type { LanguageLevel, WorkMode } from "@/domain/launch/types";
import { DuplicateAnswer, type EvaluationRecord, type LaunchProfileRow, type LaunchStore, type PlanEntry, type ResponseRow, type SessionRow } from "./store";

/** Service-role implementation of LaunchStore (migrations 0061-0064). Server only. Every read and write is scoped by the learner id the caller authenticated. */
const sessionRow = (r: Record<string, unknown>): SessionRow => ({
  id: r.id as string,
  userId: r.user_id as string,
  kind: r.kind as SessionRow["kind"],
  roleId: (r.role_id as string | null) ?? null,
  opportunitySlug: (r.opportunity_slug as string | null) ?? null,
  plan: (r.plan as PlanEntry[]) ?? [],
  rotation: r.rotation as number,
  status: r.status as SessionRow["status"],
  createdAt: r.created_at as string,
  completedAt: (r.completed_at as string | null) ?? null,
});
const responseRow = (r: Record<string, unknown>): ResponseRow => ({
  id: r.id as string,
  sessionId: r.session_id as string,
  userId: r.user_id as string,
  setId: r.set_id as string,
  questionId: r.question_id as string,
  competency: r.competency as string,
  answer: r.answer as string,
  wordCount: r.word_count as number,
  durationSeconds: (r.duration_seconds as number | null) ?? null,
  createdAt: r.created_at as string,
});
const evalRow = (r: Record<string, unknown>): EvaluationRecord => ({
  id: r.id as string,
  responseId: r.response_id as string,
  userId: r.user_id as string,
  evaluator: r.evaluator as EvaluationRecord["evaluator"],
  evalVersion: r.eval_version as string,
  setVersion: (r.set_version as string | null) ?? null,
  score: r.score === null || r.score === undefined ? null : Number(r.score),
  band: (r.band as string | null) ?? null,
  detail: r.evaluator === "deterministic" ? ((r.criteria as InterviewEvaluation) ?? null) : null,
  feedback: r.evaluator === "ai_feedback" ? ((r.feedback as AiFeedback) ?? null) : null,
  provider: (r.provider as string | null) ?? null,
  createdAt: r.created_at as string,
});

export function supabaseLaunchStore(db: SupabaseClient = adminDb()): LaunchStore {
  return {
    async createSession(s) {
      const { data, error } = await db
        .from("launch_interview_sessions")
        .insert({ user_id: s.userId, kind: s.kind, role_id: s.roleId, opportunity_slug: s.opportunitySlug, plan: s.plan, rotation: s.rotation })
        .select("*")
        .single();
      if (error) throw new Error(`session write failed: ${error.message}`);
      return sessionRow(data);
    },
    async getSession(id) {
      const { data, error } = await db.from("launch_interview_sessions").select("*").eq("id", id).maybeSingle();
      if (error) throw new Error(`session read failed: ${error.message}`);
      return data ? sessionRow(data) : null;
    },
    async listSessions(userId, limit) {
      const { data, error } = await db.from("launch_interview_sessions").select("*").eq("user_id", userId).order("created_at", { ascending: false }).limit(limit);
      if (error) throw new Error(`session read failed: ${error.message}`);
      return (data ?? []).map(sessionRow);
    },
    async completeSession(id, userId, at) {
      const { data, error } = await db.from("launch_interview_sessions").update({ status: "completed", completed_at: at }).eq("id", id).eq("user_id", userId).eq("status", "active").select("*").single();
      if (error) throw new Error(`session update failed: ${error.message}`);
      return sessionRow(data);
    },
    async addResponse(r) {
      const { data, error } = await db
        .from("launch_interview_responses")
        .insert({ session_id: r.sessionId, user_id: r.userId, set_id: r.setId, question_id: r.questionId, competency: r.competency, answer: r.answer, word_count: r.wordCount, duration_seconds: r.durationSeconds })
        .select("*")
        .single();
      if (error) {
        if (error.code === "23505") throw new DuplicateAnswer();
        throw new Error(`answer write failed: ${error.message}`);
      }
      return responseRow(data);
    },
    async listResponses(sessionId) {
      const { data, error } = await db.from("launch_interview_responses").select("*").eq("session_id", sessionId).order("created_at", { ascending: true });
      if (error) throw new Error(`answer read failed: ${error.message}`);
      return (data ?? []).map(responseRow);
    },
    async addEvaluation(e) {
      const row: Record<string, unknown> =
        e.evaluator === "deterministic"
          ? { response_id: e.responseId, user_id: e.userId, evaluator: "deterministic", eval_version: e.evalVersion, set_version: e.setVersion, score: e.detail!.score, band: e.detail!.band, criteria: e.detail, advisory: false }
          : { response_id: e.responseId, user_id: e.userId, evaluator: "ai_feedback", eval_version: e.evalVersion, set_version: e.setVersion, feedback: e.feedback, provider: e.provider, advisory: true };
      const { data, error } = await db.from("launch_interview_evaluations").insert(row).select("*").single();
      if (error) throw new Error(`evaluation write failed: ${error.message}`);
      return evalRow(data);
    },
    async listEvaluations(ids) {
      if (!ids.length) return [];
      const { data, error } = await db.from("launch_interview_evaluations").select("*").in("response_id", ids);
      if (error) throw new Error(`evaluation read failed: ${error.message}`);
      return (data ?? []).map(evalRow);
    },
    async progressPoints(userId, limit) {
      const { data, error } = await db.from("launch_interview_progress").select("competency, set_id, session_id, evaluated_at, score").eq("user_id", userId).order("evaluated_at", { ascending: false }).limit(limit);
      if (error) throw new Error(`progress read failed: ${error.message}`);
      return (data ?? [])
        .map((r) => ({ competency: r.competency as string, at: r.evaluated_at as string, score: Number(r.score), setId: r.set_id as string, sessionId: r.session_id as string }))
        .reverse();
    },
    async countSessionsSince(userId, since) {
      // Counted from the append-only ledger (migration 0105), not from rows the learner may delete.
      const { count, error } = await db.from("launch_rate_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", "session").gte("at", since);
      if (error) throw new Error(`count failed: ${error.message}`);
      return count ?? 0;
    },
    async countResponsesSince(userId, since) {
      const { count, error } = await db.from("launch_rate_events").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", "answer").gte("at", since);
      if (error) throw new Error(`count failed: ${error.message}`);
      return count ?? 0;
    },
    async getProfile(userId) {
      const { data, error } = await db.from("launch_profiles").select("*").eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`profile read failed: ${error.message}`);
      if (!data) return null;
      return {
        facts: {
          rightToWork: (data.right_to_work as string[] | null) ?? null,
          languages: (data.languages as Array<{ language: string; level?: LanguageLevel }> | null) ?? null,
          experienceMonths: (data.experience_months as number | null) ?? null,
          completedDegree: (data.completed_degree as LaunchProfileRow["facts"]["completedDegree"]) ?? null,
          willingToRelocate: (data.willing_to_relocate as boolean | null) ?? null,
        },
        prefs: { workModes: (data.work_modes as WorkMode[] | null) ?? null, paidOnly: (data.paid_only as boolean | null) ?? null },
      };
    },
    async saveProfile(userId, p) {
      const { error } = await db.from("launch_profiles").upsert({
        user_id: userId,
        right_to_work: p.facts.rightToWork,
        languages: p.facts.languages,
        experience_months: p.facts.experienceMonths,
        completed_degree: p.facts.completedDegree,
        willing_to_relocate: p.facts.willingToRelocate,
        work_modes: p.prefs.workModes,
        paid_only: p.prefs.paidOnly,
      });
      if (error) throw new Error(`profile write failed: ${error.message}`);
    },
  };
}
