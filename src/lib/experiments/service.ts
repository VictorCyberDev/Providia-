/**
 * Experiment lifecycle service (M28): define, start, evaluate (with automatic guardrail stops), decide, read models.
 * Orchestrates the pure domain and the allowlisted SQL verbs. The domain decides; SQL re-enforces; AI is not involved.
 */
import { analyzeExperiment, type AnalysisResult } from "@/domain/experiments/analysis";
import { assertStartable, ExperimentRefusal, parseDefinition, type ExperimentDefinition } from "@/domain/experiments/definition";
import type { GuardrailObservation } from "@/domain/experiments/guardrails";
import { buildLearnedReadModel, buildLearning, validateDecision, type DecisionValue, type LearnedReadModel, type LearningRow } from "@/domain/experiments/learning";
import { sha256Hex, stableStringify } from "@/lib/growth/canonical";
import { call, type ExperimentsRpc } from "./db";

export { ExperimentRefusal };

interface GetResult {
  id: string;
  key: string;
  status: "planned" | "running" | "stopped" | "completed";
  startedAt: string | null;
  definition: unknown;
  definitionHash: string | null;
  previousInformationFraction: number;
  latestAnalysis: { id: string; recommendation: string; counts: Record<string, { exposed: number; converted: number }>; asOf: string } | null;
}

interface CountsResult {
  definitionHash: string;
  variants: Record<string, { exposed: number; metrics: Record<string, number> }>;
}

/** Validate then create a planned experiment. Throws ExperimentRefusal (nothing is written) when the definition is incomplete or unsafe. */
export async function defineExperiment(rpc: ExperimentsRpc, input: Record<string, unknown>, idemKey: string) {
  const withSalt = { ...input, salt: typeof input.salt === "string" && input.salt ? input.salt : crypto.randomUUID().replace(/-/g, "") };
  const parsed = parseDefinition(withSalt);
  if (!parsed.ok) throw new ExperimentRefusal(parsed.issues);
  return call<{ experimentId: string; hypothesisId: string; status: string; startable: boolean; replayed?: boolean }>(rpc, "experiments_api_define", { p_key: idemKey, p: { definition: parsed.definition } });
}

/** Re-validate the stored definition, then start. The SQL guard validates again and freezes the definition. */
export async function startExperiment(rpc: ExperimentsRpc, experimentId: string, idemKey: string) {
  const got = await call<GetResult>(rpc, "experiments_api_get", { p: { experiment_id: experimentId } });
  assertStartable(got.definition);
  return call<{ experimentId: string; status: string; startedAt: string; definitionHash: string }>(rpc, "experiments_api_start", { p_key: idemKey, p: { experiment_id: experimentId } });
}

export const stopExperiment = (rpc: ExperimentsRpc, experimentId: string, reason: string, idemKey: string) =>
  call<{ experimentId: string; status: string; stopKind: string }>(rpc, "experiments_api_stop", { p_key: idemKey, p: { experiment_id: experimentId, kind: "manual", reason } });

export interface EvaluateOptions {
  now?: Date;
  /** Stop the experiment automatically when the analysis is blocking (guardrail breach, SRM, corrupt counts). Default true. */
  autoStop?: boolean;
}

export interface EvaluateOutcome {
  experimentId: string;
  status: string;
  analysis: AnalysisResult;
  analysisId: string | null;
  saved: boolean;
  stopped: boolean;
}

/** Build the analysis input from the live counts for one experiment and analyse it. Pure apart from the two reads. */
export async function analyzeLive(rpc: ExperimentsRpc, experimentId: string, now: Date): Promise<{ got: GetResult; definition: ExperimentDefinition; analysis: AnalysisResult }> {
  const got = await call<GetResult>(rpc, "experiments_api_get", { p: { experiment_id: experimentId } });
  if (got.status === "planned" || !got.startedAt || !got.definitionHash) throw new Error("experiments:not_started");
  const definition = assertStartable(got.definition);
  const counts = await call<CountsResult>(rpc, "experiments_api_counts", { p: { experiment_id: experimentId } });
  if (counts.definitionHash !== got.definitionHash) throw new Error("experiments:definition_changed");
  const primary = definition.primaryMetric.key;
  const arms: Record<string, { exposed: number; converted: number }> = {};
  for (const v of definition.variants) {
    const c = counts.variants[v.key];
    arms[v.key] = { exposed: c?.exposed ?? 0, converted: c?.metrics?.[primary] ?? 0 };
  }
  const guardrails: GuardrailObservation[] = definition.guardrails.map((g) => ({
    guardrailKey: g.key,
    arms: Object.fromEntries(definition.variants.map((v) => [v.key, counts.variants[v.key] ? { n: counts.variants[v.key]!.exposed, x: counts.variants[v.key]!.metrics?.[g.metric] ?? 0 } : undefined])),
  }));
  const analysis = analyzeExperiment({ definition, startedAt: got.startedAt, asOf: now.toISOString(), arms, guardrails, previousInformationFraction: got.previousInformationFraction });
  return { got, definition, analysis };
}

const stopKindOf = (a: AnalysisResult): "guardrail" | "srm" | "data_integrity" | null =>
  !a.blocking ? null : a.reasonCodes.includes("guardrail_breached") ? "guardrail" : a.reasonCodes.includes("srm") ? "srm" : "data_integrity";

/**
 * Analyse the live counts, store an append-only snapshot (skipped when nothing changed since the last one), and stop the
 * experiment automatically when a guardrail is breached or the data is invalid. Idempotent: the key derives from the content.
 */
export async function evaluateExperiment(rpc: ExperimentsRpc, experimentId: string, opts: EvaluateOptions = {}): Promise<EvaluateOutcome> {
  const now = opts.now ?? new Date();
  const { got, analysis } = await analyzeLive(rpc, experimentId, now);
  const latest = got.latestAnalysis;
  const sameAsLatest = Boolean(latest && latest.recommendation === analysis.recommendation && stableStringify(latest.counts) === stableStringify(analysis.counts));
  const stopKind = (opts.autoStop ?? true) && got.status === "running" ? stopKindOf(analysis) : null;
  // Nothing changed since the last snapshot and nothing needs stopping: do not append a duplicate.
  if (sameAsLatest && !stopKind) return { experimentId, status: got.status, analysis, analysisId: latest!.id, saved: false, stopped: false };
  const payload = {
    experiment_id: experimentId,
    as_of: now.toISOString(),
    definition_hash: got.definitionHash,
    recommendation: analysis.recommendation,
    blocking: analysis.blocking,
    is_interim: analysis.isInterim,
    information_fraction: analysis.informationFraction,
    winner: analysis.winner,
    reason_codes: analysis.reasonCodes,
    reasons: analysis.reasons,
    counts: analysis.counts,
    result: analysis,
    ...(stopKind ? { stop: { kind: stopKind } } : {}),
  };
  const key = `an:${experimentId.slice(0, 8)}:${sha256Hex(stableStringify(payload)).slice(0, 40)}`;
  const saved = await call<{ analysisId: string; stopped: boolean }>(rpc, "experiments_api_save_analysis", { p_key: key, p: payload });
  return { experimentId, status: saved.stopped ? "stopped" : got.status, analysis, analysisId: saved.analysisId, saved: true, stopped: saved.stopped };
}

export interface DecisionInput {
  experimentId: string;
  analysisId: string;
  decision: DecisionValue;
  overrideReason?: string;
  observationIds?: string[];
  decidedBy?: string;
}

/** Record a decision against a stored analysis. The domain hard rules run first; the SQL function enforces the same rules again. */
export async function recordExperimentDecision(rpc: ExperimentsRpc, input: DecisionInput, idemKey: string) {
  const got = await call<GetResult>(rpc, "experiments_api_get", { p: { experiment_id: input.experimentId } });
  const definition = assertStartable(got.definition);
  const stored = await call<{ result: AnalysisResult; recommendation: AnalysisResult["recommendation"]; blocking: boolean }>(rpc, "experiments_api_get_analysis", { p: { experiment_id: input.experimentId, analysis_id: input.analysisId } });
  const issues = validateDecision(stored, input.decision, input.overrideReason);
  if (issues.length) throw new DecisionRefusal(issues.map((i) => ({ code: i.code, message: i.message })));
  const learning = buildLearning(definition, stored.result, input.decision);
  return call<{ decisionId: string; learningId: string; hypothesisOutcome: string; growthDecisionId: string | null; observationsCited: number }>(rpc, "experiments_api_record_decision", {
    p_key: idemKey,
    p: {
      experiment_id: input.experimentId,
      analysis_id: input.analysisId,
      decision: input.decision,
      override_reason: input.overrideReason,
      observation_ids: input.observationIds ?? [],
      decided_by: input.decidedBy,
      learning: {
        kind: learning.kind,
        statement: learning.statement,
        conclusive: learning.conclusive,
        area: learning.area,
        surface: learning.surface,
        effect: learning.effect,
      },
    },
  });
}

export class DecisionRefusal extends Error {
  constructor(readonly issues: Array<{ code: string; message: string }>) {
    super(`experiments:decision_refused:${issues.map((i) => i.code).join(",")}`);
    this.name = "DecisionRefusal";
  }
}

export const listExperiments = (rpc: ExperimentsRpc, p: { status?: string; limit?: number } = {}) => call<{ experiments: Array<Record<string, unknown>> }>(rpc, "experiments_api_list", { p });

/** The "what we learned" read model for growth demand, the authority planner and product prioritisation. */
export async function learnedReadModel(rpc: ExperimentsRpc, area?: string): Promise<LearnedReadModel> {
  const r = await call<{ learnings: LearningRow[] }>(rpc, "experiments_api_learned", { p: area ? { area } : {} });
  return buildLearnedReadModel(r.learnings);
}

/** Cron: evaluate every running experiment so a guardrail breach stops it without anyone looking. */
export async function sweepRunning(rpc: ExperimentsRpc, now = new Date()): Promise<{ checked: number; stopped: string[]; errors: number }> {
  const { experiments } = await listExperiments(rpc, { status: "running", limit: 200 });
  const stopped: string[] = [];
  let errors = 0;
  for (const e of experiments) {
    try {
      const out = await evaluateExperiment(rpc, String(e.id), { now, autoStop: true });
      if (out.stopped) stopped.push(String(e.key));
    } catch {
      errors += 1;
    }
  }
  return { checked: experiments.length, stopped, errors };
}
