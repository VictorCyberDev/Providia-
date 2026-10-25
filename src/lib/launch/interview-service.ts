import { FRAMEWORKS } from "@/domain/career/registry";
import type { CareerFramework } from "@/domain/career/types";
import { buildRolePlan, buildSetPlan, toPublic, type InterviewQuestion, type InterviewSet, type PublicQuestion } from "@/domain/launch/interview";
import { requestAiFeedback, type AiFeedback, type InterviewFeedbackProvider } from "@/domain/launch/interview-ai";
import { evaluateAnswer, sessionCoverage, EVAL_VERSION, type InterviewEvaluation } from "@/domain/launch/interview-eval";
import { competencyTrends, interviewState, type CompetencyTrend, type InterviewState } from "@/domain/launch/interview-progress";
import { DuplicateAnswer, type LaunchStore, type PlanEntry, type ResponseRow, type SessionRow } from "./store";

/**
 * Interview practice service. Authoritative and server-side: the learner id comes from the verified session, a session or answer can only be
 * reached by its owner (another learner's id is indistinguishable from a missing one), the question must be part of the stored plan,
 * and the deterministic evaluation is computed here, never taken from the client.
 *
 * Practice produces coverage feedback and improvement tracking ONLY. This module has no dependency on the learner evidence ledger and
 * no code path that can create, raise or change skill evidence; the optional AI feedback is sanitised advice and cannot carry a number.
 */
export class LaunchError extends Error {
  constructor(public code: "bad_input" | "not_found" | "blocked" | "conflict" | "rate_limited", message: string) {
    super(message);
  }
}

export interface InterviewDeps {
  store: LaunchStore;
  sets: () => InterviewSet[];
  /** null when no AI provider is configured: AI feedback is then simply unavailable. */
  ai: InterviewFeedbackProvider | null;
  now: () => Date;
  frameworks?: CareerFramework[];
}

export const LIMITS = { sessionsPerDay: 20, answersPerDay: 80, maxAnswerChars: 8000, maxQuestions: 12 } as const;
const DAY = 86_400_000;

const mergedFw = (frameworks: CareerFramework[]): CareerFramework => ({
  info: frameworks[0]!.info,
  competencies: frameworks.flatMap((f) => f.competencies),
  skills: frameworks.flatMap((f) => f.skills),
  roles: frameworks.flatMap((f) => f.roles),
});

export interface StartInput {
  /** A career role id (role plan plus behavioural questions). */
  roleId?: string;
  /** Or a non-role set kind. */
  set?: "behavioural" | "scholarship";
  /** Optional: the opportunity this practice is for (stored for context only). */
  opportunitySlug?: string;
  count?: number;
}

export interface SessionView {
  id: string;
  kind: SessionRow["kind"];
  roleId: string | null;
  roleName: string | null;
  opportunitySlug: string | null;
  status: SessionRow["status"];
  createdAt: string;
  completedAt: string | null;
  total: number;
  answered: number;
  questions: Array<PublicQuestion & { answered: boolean; reason: string }>;
}

function findQ(sets: InterviewSet[], e: Pick<PlanEntry, "setId" | "questionId">): { set: InterviewSet; q: InterviewQuestion } | null {
  const set = sets.find((s) => s.id === e.setId);
  const q = set?.questions.find((x) => x.id === e.questionId);
  return set && q ? { set, q } : null;
}

const labelOf = (set: InterviewSet, competency: string, fw: CareerFramework): string =>
  set.kind === "role" ? (fw.competencies.find((c) => c.id === competency)?.name ?? competency) : (set.competencies?.find((c) => c.id === competency)?.name ?? competency);

/** Owner-only access. A missing session and someone else's are the same answer. */
async function ownedSession(deps: InterviewDeps, userId: string, sessionId: unknown): Promise<SessionRow> {
  if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new LaunchError("not_found", "no such session");
  const s = await deps.store.getSession(sessionId);
  if (!s || s.userId !== userId) throw new LaunchError("not_found", "no such session");
  return s;
}

function viewOf(deps: InterviewDeps, s: SessionRow, answeredIds: Set<string>): SessionView {
  const sets = deps.sets();
  const fw = mergedFw(deps.frameworks ?? FRAMEWORKS);
  const questions = s.plan.flatMap((e) => {
    const f = findQ(sets, e);
    return f ? [{ ...toPublic(f.q, f.set, e.competencyLabel || labelOf(f.set, e.competency, fw)), answered: answeredIds.has(e.questionId), reason: "" }] : [];
  });
  const role = s.roleId ? fw.roles.find((r) => r.id === s.roleId) : null;
  return { id: s.id, kind: s.kind, roleId: s.roleId, roleName: role?.name ?? null, opportunitySlug: s.opportunitySlug, status: s.status, createdAt: s.createdAt, completedAt: s.completedAt, total: s.plan.length, answered: answeredIds.size, questions };
}

export async function startSession(deps: InterviewDeps, userId: string, input: StartInput): Promise<SessionView> {
  const sets = deps.sets();
  const fw = mergedFw(deps.frameworks ?? FRAMEWORKS);
  const count = Math.max(1, Math.min(Math.floor(input.count ?? 6), LIMITS.maxQuestions));
  const since = new Date(deps.now().getTime() - DAY).toISOString();
  if ((await deps.store.countSessionsSince(userId, since)) >= LIMITS.sessionsPerDay) throw new LaunchError("rate_limited", "Too many practice sessions today. Come back tomorrow.");
  if (input.opportunitySlug !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.opportunitySlug)) throw new LaunchError("bad_input", "bad opportunity");
  if (!!input.roleId === !!input.set) throw new LaunchError("bad_input", "choose a role or a set, not both and not neither");

  const past = await deps.store.listSessions(userId, 50);
  const rotation = past.filter((p) => (input.roleId ? p.roleId === input.roleId : p.kind === input.set)).length;
  let plan;
  let kind: SessionRow["kind"];
  if (input.roleId) {
    if (!fw.roles.some((r) => r.id === input.roleId)) throw new LaunchError("bad_input", "unknown role");
    plan = buildRolePlan(fw, input.roleId, sets, { count, rotation });
    kind = "role";
  } else {
    const set = sets.find((s) => s.kind === input.set);
    if (!set) throw new LaunchError("not_found", "no such question set");
    plan = buildSetPlan(set, { count, rotation });
    kind = set.kind;
  }
  if (!plan.items.length) throw new LaunchError("not_found", "there are no authored questions for this role yet");
  const entries: PlanEntry[] = plan.items.map((i) => ({ setId: i.setId, questionId: i.questionId, competency: i.competency, competencyLabel: i.competencyLabel }));
  const row = await deps.store.createSession({ userId, kind, roleId: input.roleId ?? null, opportunitySlug: input.opportunitySlug ?? null, plan: entries, rotation });
  const view = viewOf(deps, row, new Set());
  view.questions.forEach((q, i) => (q.reason = plan.items[i]?.reason ?? ""));
  return view;
}

export interface AnswerView {
  responseId: string;
  evaluation: InterviewEvaluation;
  /** Revealed only after the learner has answered. */
  reveal: { strongAnswerDemonstrates: string[]; redFlags: string[] };
  /** Optional, untrusted advice; never a score. */
  ai: { provider: string; feedback: AiFeedback } | null;
  sessionAnswered: number;
  sessionTotal: number;
}

export async function submitAnswer(deps: InterviewDeps, userId: string, sessionId: unknown, input: { questionId: unknown; answer: unknown; durationSeconds?: unknown; aiFeedback?: unknown }): Promise<AnswerView> {
  const session = await ownedSession(deps, userId, sessionId);
  if (session.status !== "active") throw new LaunchError("blocked", "This practice session is finished.");
  if (typeof input.questionId !== "string") throw new LaunchError("bad_input", "questionId required");
  const entry = session.plan.find((p) => p.questionId === input.questionId);
  if (!entry) throw new LaunchError("bad_input", "that question is not part of this session");
  const found = findQ(deps.sets(), entry);
  if (!found) throw new LaunchError("not_found", "the question is no longer available");
  if (typeof input.answer !== "string") throw new LaunchError("bad_input", "answer must be text");
  const answer = input.answer.replace(/\u0000/g, "").trim();
  if (!answer) throw new LaunchError("bad_input", "write an answer first");
  if (answer.length > LIMITS.maxAnswerChars) throw new LaunchError("bad_input", `answers are limited to ${LIMITS.maxAnswerChars} characters`);
  const duration = typeof input.durationSeconds === "number" && Number.isFinite(input.durationSeconds) ? Math.max(0, Math.min(3600, Math.round(input.durationSeconds))) : null;
  const since = new Date(deps.now().getTime() - DAY).toISOString();
  if ((await deps.store.countResponsesSince(userId, since)) >= LIMITS.answersPerDay) throw new LaunchError("rate_limited", "Too many answers today. Come back tomorrow.");

  const evaluation = evaluateAnswer(found.q, answer);
  let response: ResponseRow;
  try {
    response = await deps.store.addResponse({ sessionId: session.id, userId, setId: entry.setId, questionId: entry.questionId, competency: entry.competency, answer, wordCount: evaluation.structure.words, durationSeconds: duration });
  } catch (e) {
    if (e instanceof DuplicateAnswer) throw new LaunchError("conflict", "You already answered this question in this session.");
    throw e;
  }
  await deps.store.addEvaluation({ responseId: response.id, userId, evaluator: "deterministic", evalVersion: EVAL_VERSION, setVersion: found.set.version, detail: evaluation });

  let ai: AnswerView["ai"] = null;
  if (input.aiFeedback === true && deps.ai) {
    ai = await requestAiFeedback(deps.ai, {
      question: { id: found.q.id, prompt: found.q.prompt, competency: found.q.competency, strongAnswerDemonstrates: found.q.strongAnswerDemonstrates },
      answer,
      deterministic: { band: evaluation.band, missing: evaluation.criteria.flatMap((c) => c.missing).slice(0, 6) },
    });
    if (ai) await deps.store.addEvaluation({ responseId: response.id, userId, evaluator: "ai_feedback", evalVersion: EVAL_VERSION, setVersion: found.set.version, feedback: ai.feedback, provider: ai.provider });
  }
  const answered = (await deps.store.listResponses(session.id)).length;
  return { responseId: response.id, evaluation, reveal: { strongAnswerDemonstrates: found.q.strongAnswerDemonstrates, redFlags: found.q.redFlags }, ai, sessionAnswered: answered, sessionTotal: session.plan.length };
}

export interface SessionSummary {
  session: SessionView;
  coverage: number | null;
  byCompetency: Array<{ competency: string; label: string; coverage: number }>;
  answers: Array<{ questionId: string; prompt: string; answer: string; evaluation: InterviewEvaluation | null; ai: { provider: string; feedback: AiFeedback } | null }>;
}

async function summaryOf(deps: InterviewDeps, session: SessionRow): Promise<SessionSummary> {
  const sets = deps.sets();
  const responses = await deps.store.listResponses(session.id);
  const evals = await deps.store.listEvaluations(responses.map((r) => r.id));
  const answers = responses.map((r) => {
    const f = findQ(sets, r);
    const det = evals.find((e) => e.responseId === r.id && e.evaluator === "deterministic");
    const ai = evals.find((e) => e.responseId === r.id && e.evaluator === "ai_feedback");
    return { questionId: r.questionId, prompt: f?.q.prompt ?? "", answer: r.answer, evaluation: det?.detail ?? null, ai: ai?.feedback && ai.provider ? { provider: ai.provider, feedback: ai.feedback } : null, competency: r.competency };
  });
  const scored = answers.filter((a) => a.evaluation);
  const comp = new Map<string, number[]>();
  for (const a of scored) comp.set(a.competency, [...(comp.get(a.competency) ?? []), a.evaluation!.score]);
  const labels = new Map(session.plan.map((p) => [p.competency, p.competencyLabel]));
  return {
    session: viewOf(deps, session, new Set(responses.map((r) => r.questionId))),
    coverage: sessionCoverage(scored.map((a) => a.evaluation!)),
    byCompetency: [...comp].map(([competency, xs]) => ({ competency, label: labels.get(competency) ?? competency, coverage: Math.round((xs.reduce((n, x) => n + x, 0) / xs.length) * 1000) / 1000 })),
    answers: answers.map((a) => ({ questionId: a.questionId, prompt: a.prompt, answer: a.answer, evaluation: a.evaluation, ai: a.ai })),
  };
}

export async function getSession(deps: InterviewDeps, userId: string, sessionId: unknown): Promise<SessionSummary> {
  return summaryOf(deps, await ownedSession(deps, userId, sessionId));
}

/** Finishing needs at least one answer: an empty session is not "practice". */
export async function completeSession(deps: InterviewDeps, userId: string, sessionId: unknown): Promise<SessionSummary> {
  const s = await ownedSession(deps, userId, sessionId);
  if (s.status !== "active") return summaryOf(deps, s);
  if (!(await deps.store.listResponses(s.id)).length) throw new LaunchError("blocked", "Answer at least one question before finishing.");
  const done = await deps.store.completeSession(s.id, userId, deps.now().toISOString());
  return summaryOf(deps, done);
}

export interface ProgressView {
  state: InterviewState;
  trends: CompetencyTrend[];
  recentSessions: Array<{ id: string; kind: SessionRow["kind"]; roleId: string | null; status: SessionRow["status"]; createdAt: string; completedAt: string | null; answered: number; total: number }>;
}

export async function progressFor(deps: InterviewDeps, userId: string): Promise<ProgressView> {
  const sets = deps.sets();
  const fw = mergedFw(deps.frameworks ?? FRAMEWORKS);
  const points = await deps.store.progressPoints(userId, 400);
  const labelFor = (setId: string, competency: string) => {
    const set = sets.find((s) => s.id === setId);
    return set ? labelOf(set, competency, fw) : competency;
  };
  const scored = points.map((p) => ({ competency: p.competency, label: labelFor(p.setId, p.competency), at: p.at, score: p.score }));
  const sessions = await deps.store.listSessions(userId, 20);
  const completed = sessions.filter((s) => s.status === "completed" && s.completedAt).map((s) => ({ completedAt: s.completedAt! }));
  const recent = [];
  for (const s of sessions.slice(0, 8)) recent.push({ id: s.id, kind: s.kind, roleId: s.roleId, status: s.status, createdAt: s.createdAt, completedAt: s.completedAt, answered: (await deps.store.listResponses(s.id)).length, total: s.plan.length });
  return { state: interviewState(completed, scored), trends: competencyTrends(scored), recentSessions: recent };
}
