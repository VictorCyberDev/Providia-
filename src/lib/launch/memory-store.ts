import { randomUUID } from "node:crypto";
import { DuplicateAnswer, type EvaluationRecord, type LaunchProfileRow, type LaunchStore, type ResponseRow, type SessionRow } from "./store";

/** In-memory LaunchStore for tests. Mirrors the database rules that matter to the service (ownership, one answer per question, append-only). */
export function memoryLaunchStore(opts: { now?: () => Date } = {}): LaunchStore & { dump(): { sessions: SessionRow[]; responses: ResponseRow[]; evaluations: EvaluationRecord[] } } {
  const now = opts.now ?? (() => new Date());
  const sessions = new Map<string, SessionRow>();
  const responses = new Map<string, ResponseRow>();
  const evaluations = new Map<string, EvaluationRecord>();
  const profiles = new Map<string, LaunchProfileRow>();
  const iso = () => now().toISOString();
  return {
    async createSession(s) {
      const row: SessionRow = { id: randomUUID(), userId: s.userId, kind: s.kind, roleId: s.roleId, opportunitySlug: s.opportunitySlug, plan: s.plan, rotation: s.rotation, status: "active", createdAt: iso(), completedAt: null };
      sessions.set(row.id, row);
      return structuredClone(row);
    },
    async getSession(id) {
      const s = sessions.get(id);
      return s ? structuredClone(s) : null;
    },
    async listSessions(userId, limit) {
      return [...sessions.values()].filter((s) => s.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit).map((s) => structuredClone(s));
    },
    async completeSession(id, userId, at) {
      const s = sessions.get(id);
      if (!s || s.userId !== userId) throw new Error("no such session");
      if (s.status !== "active") throw new Error("a finished session cannot change");
      s.status = "completed";
      s.completedAt = at;
      return structuredClone(s);
    },
    async addResponse(r) {
      const s = sessions.get(r.sessionId);
      if (!s || s.userId !== r.userId) throw new Error("no such session for this learner");
      if (s.status !== "active") throw new Error("the session is not active");
      if (!s.plan.some((p) => p.questionId === r.questionId && p.setId === r.setId && p.competency === r.competency)) throw new Error("the question is not part of this session's plan");
      if ([...responses.values()].some((x) => x.sessionId === r.sessionId && x.questionId === r.questionId)) throw new DuplicateAnswer();
      const row: ResponseRow = { id: randomUUID(), sessionId: r.sessionId, userId: r.userId, setId: r.setId, questionId: r.questionId, competency: r.competency, answer: r.answer, wordCount: r.wordCount, durationSeconds: r.durationSeconds, createdAt: iso() };
      responses.set(row.id, row);
      return structuredClone(row);
    },
    async listResponses(sessionId) {
      return [...responses.values()].filter((r) => r.sessionId === sessionId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r) => structuredClone(r));
    },
    async addEvaluation(e) {
      const r = responses.get(e.responseId);
      if (!r || r.userId !== e.userId) throw new Error("no such response for this learner");
      if ([...evaluations.values()].some((x) => x.responseId === e.responseId && x.evaluator === e.evaluator)) throw new Error("already evaluated");
      if (e.evaluator === "ai_feedback" && (e.detail || !e.provider)) throw new Error("AI feedback carries advice and a provider, never a score");
      if (e.evaluator === "deterministic" && !e.detail) throw new Error("a deterministic evaluation carries the detail");
      const row: EvaluationRecord = {
        id: randomUUID(), responseId: e.responseId, userId: e.userId, evaluator: e.evaluator, evalVersion: e.evalVersion, setVersion: e.setVersion,
        score: e.evaluator === "deterministic" ? e.detail!.score : null, band: e.evaluator === "deterministic" ? e.detail!.band : null,
        detail: e.detail ?? null, feedback: e.feedback ?? null, provider: e.provider ?? null, createdAt: iso(),
      };
      evaluations.set(row.id, row);
      return structuredClone(row);
    },
    async listEvaluations(ids) {
      return [...evaluations.values()].filter((e) => ids.includes(e.responseId)).map((e) => structuredClone(e));
    },
    async progressPoints(userId, limit) {
      return [...evaluations.values()]
        .filter((e) => e.userId === userId && e.evaluator === "deterministic" && e.score !== null)
        .map((e) => {
          const r = responses.get(e.responseId)!;
          return { competency: r.competency, at: e.createdAt, score: e.score!, setId: r.setId, sessionId: r.sessionId };
        })
        .sort((a, b) => a.at.localeCompare(b.at))
        .slice(-limit);
    },
    async countSessionsSince(userId, since) {
      return [...sessions.values()].filter((s) => s.userId === userId && s.createdAt >= since).length;
    },
    async countResponsesSince(userId, since) {
      return [...responses.values()].filter((r) => r.userId === userId && r.createdAt >= since).length;
    },
    async getProfile(userId) {
      const p = profiles.get(userId);
      return p ? structuredClone(p) : null;
    },
    async saveProfile(userId, p) {
      profiles.set(userId, structuredClone(p));
    },
    dump: () => ({ sessions: [...sessions.values()], responses: [...responses.values()], evaluations: [...evaluations.values()] }),
  };
}
