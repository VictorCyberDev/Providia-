import { collectRegistry, type Registry } from "@/domain/career/registry";
import type { Course } from "@/domain/learn/course";
import { buildContext } from "@/domain/lecturer/context";
import { checkCheckpoint, deterministicHelp, integrityRefusal } from "@/domain/lecturer/fallback";
import { assessmentGuard, detectInjection, SAFETY_MESSAGE, sanitizeLearnerText } from "@/domain/lecturer/integrity";
import { planTeaching } from "@/domain/lecturer/policy";
import { postCheck } from "@/domain/lecturer/postcheck";
import { assemblePrompt } from "@/domain/lecturer/prompt";
import type { CheckpointAttempt, LecturerResponse, RequestedMode, Surface } from "@/domain/lecturer/types";
import type { LecturerProvider } from "./provider";
import type { QuotaPort } from "./quota";
import { loadLearner, type StatePort } from "./state";

/**
 * Orchestration of one lecturer turn. Everything external is injected (provider, quota, state, course lookup),
 * so tests run with fakes and no real model. This module has no function that writes learner state: its only
 * side effects are the quota counter (usage accounting) and a content-free telemetry log line.
 */
export interface LecturerDeps {
  provider: LecturerProvider | null;
  quota: QuotaPort;
  state: StatePort;
  getCourse: (slug: string) => Course | undefined;
  registry?: Registry;
  log?: (event: Record<string, unknown>) => void;
}

export interface LecturerRequest {
  userId: string;
  token: string;
  plus: boolean;
  courseSlug: string;
  lessonId: string;
  mode: RequestedMode;
  message: string;
  surface: Surface;
  goalRoleId?: string | null;
  checkpointAttempts: CheckpointAttempt[];
  hintLevel?: number;
  signal?: AbortSignal;
}

export type LecturerResult = { status: 200; body: LecturerResponse } | { status: 404; body: { reason: "not-found" } };

export async function runLecturer(deps: LecturerDeps, req: LecturerRequest): Promise<LecturerResult> {
  const log = deps.log ?? (() => {});
  const course = deps.getCourse(req.courseSlug);
  if (!course || !course.modules.some((m) => m.lessons.some((l) => l.id === req.lessonId))) return { status: 404, body: { reason: "not-found" } };
  const registry = deps.registry ?? collectRegistry();
  const message = sanitizeLearnerText(req.message);

  // 1. Assessment integrity first: no model, no quota, no context.
  // Unknown is restricted, never free: if the status cannot be read the cost of a wrong "not live" is leaked answers, the cost of a wrong "live" is one refused question.
  const attempt = await deps.state.attemptStatus(req.userId, req.courseSlug).catch(() => ({ live: true, known: false }));
  const verdict = assessmentGuard({ surface: req.surface, attempt, message });
  if (verdict.restricted) {
    log({ evt: "lecturer", outcome: "integrity-refusal", reason: verdict.reason });
    return { status: 200, body: integrityRefusal() };
  }

  const learner = await loadLearner(deps.state, req.userId, req.courseSlug, req.checkpointAttempts);
  const built = buildContext({ course, lessonId: req.lessonId, learner, goalRoleId: req.goalRoleId, registry });
  if (!built) return { status: 404, body: { reason: "not-found" } };
  const plan = planTeaching(built.context, req.mode);

  // 2. Learner text that tries to change the rules or reach state/keys: refuse that part, teach from the lesson, no model call.
  const injection = detectInjection(message);
  if (injection.flagged) {
    const help = deterministicHelp(built.context, plan, { hintLevel: req.hintLevel, reason: "safety" });
    log({ evt: "lecturer", outcome: "injection-refused", kinds: injection.kinds, mode: plan.mode });
    return { status: 200, body: { ...help, message: `${SAFETY_MESSAGE} ${help.message}` } };
  }

  const fallback = (reason: LecturerResponse["degradedReason"]): LecturerResult => {
    log({ evt: "lecturer", outcome: "degraded", reason, mode: plan.mode });
    return { status: 200, body: deterministicHelp(built.context, plan, { hintLevel: req.hintLevel, reason }) };
  };

  if (!deps.provider) return fallback("model-unavailable");
  const q = await deps.quota.take({ userId: req.userId, token: req.token, plus: req.plus }).catch(() => ({ ok: false, limit: 0 }));
  if (!q.ok) return fallback("daily-limit");

  const prompt = assemblePrompt({ context: built.context, plan, message, injectionKinds: injection.kinds, hintLevel: req.hintLevel });
  let raw: string;
  try {
    raw = await deps.provider.complete({ system: prompt.system, user: prompt.user, maxTokens: prompt.maxTokens, signal: req.signal });
  } catch {
    return fallback("model-unavailable");
  }
  const checked = postCheck(raw, { course, mode: plan.mode });
  if (!checked.reply) {
    log({ evt: "lecturer", outcome: "postcheck-rejected", issues: checked.issues, mode: plan.mode });
    return fallback("model-unavailable");
  }
  log({ evt: "lecturer", outcome: "ok", mode: plan.mode, depth: plan.depth, issues: checked.issues, tokensIn: built.budget.usedTokens });
  return { status: 200, body: { mode: plan.mode, ...checked.reply, plan: { reasons: plan.reasons }, degraded: false } };
}

export { checkCheckpoint };
