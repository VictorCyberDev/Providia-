/**
 * Decisions and learning artifacts (M28).
 *
 * A decision is a human or operator act recorded against an analysis snapshot; it is never produced by AI and it cannot
 * contradict the hard rules (a blocking analysis can only be stopped; `ship` needs an analysis that recommends it).
 * A learning artifact states, deterministically, what the evidence does and does not show. "Inconclusive" is reported as
 * "no conclusion", never as "no effect" and never as a loss: unknown stays unknown.
 */
import type { AnalysisResult, Recommendation } from "./analysis";
import type { ExperimentDefinition } from "./definition";
import { definitionArea } from "./definition";
import type { ExperimentArea } from "./surfaces";

export type DecisionValue = Recommendation;
export const DECISION_VALUES: readonly DecisionValue[] = ["ship", "stop", "extend", "inconclusive"];
export const MIN_OVERRIDE_REASON = 20;

export interface DecisionIssue {
  code: "ship_not_supported" | "blocking_requires_stop" | "override_reason_required";
  message: string;
}

/** Hard rules for recording a decision against an analysis. Returns [] when the decision may be recorded. */
export function validateDecision(analysis: Pick<AnalysisResult, "recommendation" | "blocking">, decision: DecisionValue, overrideReason?: string | null): DecisionIssue[] {
  const out: DecisionIssue[] = [];
  if (decision === "ship" && analysis.recommendation !== "ship") out.push({ code: "ship_not_supported", message: `Cannot ship: the analysis recommends "${analysis.recommendation}". A winner is never declared without a passing analysis.` });
  if (analysis.blocking && decision !== "stop") out.push({ code: "blocking_requires_stop", message: "The analysis is blocking (invalid data or a breached guardrail): the only permitted decision is stop." });
  if (decision !== analysis.recommendation && decision !== "ship" && !(analysis.blocking && decision === "stop")) {
    if (!overrideReason || overrideReason.trim().length < MIN_OVERRIDE_REASON) out.push({ code: "override_reason_required", message: `Deciding "${decision}" against the recommendation "${analysis.recommendation}" needs a written reason of at least ${MIN_OVERRIDE_REASON} characters.` });
  }
  return out;
}

export type HypothesisOutcome = "supported" | "refuted" | "inconclusive";

/**
 * What the hypothesis status becomes. Only a clean ship supports it and only a significant primary-metric harm refutes it.
 * Invalid data, a guardrail stop, or an underpowered result leaves it inconclusive.
 */
export function hypothesisOutcome(analysis: Pick<AnalysisResult, "recommendation" | "blocking" | "reasonCodes">): HypothesisOutcome {
  if (analysis.recommendation === "ship") return "supported";
  if (analysis.recommendation === "stop" && !analysis.blocking && (analysis.reasonCodes.includes("significant_harm") || analysis.reasonCodes.includes("interim_harm"))) return "refuted";
  return "inconclusive";
}

export type LearningKind = "adopt_variant" | "keep_control" | "needs_more_data" | "invalid_experiment" | "guardrail_stop" | "no_conclusion";

export interface LearningArtifact {
  experimentKey: string;
  area: ExperimentArea | null;
  surface: string;
  kind: LearningKind;
  /** Deterministic sentence built from the numbers; no model wrote it. */
  statement: string;
  conclusive: boolean;
  hypothesisOutcome: HypothesisOutcome;
  winner: string | null;
  effect: { variant: string; diff: number; ciLow: number; ciHigh: number; control: number; treatment: number; exposedControl: number; exposedTreatment: number } | null;
  demandObjectId: string | null;
}

const pp = (v: number) => `${(v * 100).toFixed(2)} pp`;

export function buildLearning(def: ExperimentDefinition, analysis: AnalysisResult, decision: DecisionValue): LearningArtifact {
  const area = definitionArea(def);
  const out = hypothesisOutcome(analysis);
  const lead = analysis.comparisons.find((c) => c.variant === analysis.winner) ?? [...analysis.comparisons].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))[0] ?? null;
  const effect = lead
    ? { variant: lead.variant, diff: lead.diff, ciLow: lead.ci.low, ciHigh: lead.ci.high, control: lead.control.rate, treatment: lead.treatment.rate, exposedControl: lead.control.exposed, exposedTreatment: lead.treatment.exposed }
    : null;
  const metric = def.primaryMetric.key;
  const where = `${def.surface}`;
  let kind: LearningKind;
  let statement: string;
  let conclusive = false;

  if (analysis.reasonCodes.includes("data_integrity") || analysis.reasonCodes.includes("srm")) {
    kind = "invalid_experiment";
    statement = `Experiment on ${where} was invalid (${analysis.reasonCodes.includes("srm") ? "sample ratio mismatch" : "inconsistent counts"}); it teaches nothing about ${metric}.`;
  } else if (analysis.reasonCodes.includes("guardrail_breached")) {
    kind = "guardrail_stop";
    statement = `Experiment on ${where} was stopped because a guardrail was breached; the primary result is not used. ${analysis.reasons.join(" ")}`;
  } else if (decision === "ship" && lead && analysis.winner) {
    kind = "adopt_variant";
    conclusive = true;
    statement = `On ${where}, variant "${lead.variant}" changed ${metric} by ${pp(lead.diff)} (${(lead.ci.level * 100).toFixed(1)}% CI ${pp(lead.ci.low)} to ${pp(lead.ci.high)}) versus control (control ${(lead.control.rate * 100).toFixed(2)}%, variant ${(lead.treatment.rate * 100).toFixed(2)}%; ${lead.treatment.exposed} and ${lead.control.exposed} exposed units). Hypothesis supported.`;
  } else if (out === "refuted" && lead) {
    kind = "keep_control";
    conclusive = true;
    statement = `On ${where}, variant "${lead.variant}" made ${metric} worse by ${pp(Math.abs(lead.diff))} (CI ${pp(lead.ci.low)} to ${pp(lead.ci.high)}). Keep the control. Hypothesis refuted.`;
  } else if (decision === "extend") {
    kind = "needs_more_data";
    statement = `Experiment on ${where} needs more data before anything can be said about ${metric}.`;
  } else {
    kind = "no_conclusion";
    statement = `Experiment on ${where} reached no conclusion about ${metric}: this is not evidence of no effect. ${analysis.reasons.slice(0, 2).join(" ")}`;
  }
  return { experimentKey: def.key, area, surface: def.surface, kind, statement, conclusive, hypothesisOutcome: out, winner: kind === "adopt_variant" ? analysis.winner : null, effect, demandObjectId: def.hypothesis.demandObjectId ?? null };
}

export interface LearningRow {
  experimentKey: string;
  area: ExperimentArea | null;
  surface: string;
  kind: LearningKind;
  statement: string;
  conclusive: boolean;
  hypothesisOutcome: HypothesisOutcome;
  demandObjectId: string | null;
  decisionId: string;
  decidedAt: string;
}

export const ALL_AREAS: readonly ExperimentArea[] = ["search", "product", "learning", "conversion", "distribution", "referrals", "partnerships"];

export interface LearnedReadModel {
  total: number;
  /** Conclusive adoptions, newest first. */
  adopt: LearningRow[];
  /** Conclusive "keep control" findings, newest first. */
  keepControl: LearningRow[];
  /** Everything that taught us nothing yet; never presented as a negative result. */
  unresolved: LearningRow[];
  /** Feeds growth demand objects: how experiments bore on a demand object. Advisory text only; it never edits demand truth. */
  demandHints: Array<{ demandObjectId: string; experimentKey: string; signal: HypothesisOutcome; decisionId: string }>;
  /** Feeds the authority planner: which surfaces have conclusive learning to reuse in content and distribution. */
  plannerHints: Array<{ area: ExperimentArea; surface: string; guidance: string; experimentKey: string }>;
  /** Feeds product prioritisation: per area, how much is conclusively known, and which areas have NO evidence yet. */
  prioritisation: { byArea: Array<{ area: ExperimentArea; conclusive: number; unresolved: number }>; areasWithNoEvidence: ExperimentArea[] };
}

const newestFirst = (a: LearningRow, b: LearningRow) => b.decidedAt.localeCompare(a.decidedAt);

/** The "what we learned" read model consumed by growth demand, the authority planner and product prioritisation. */
export function buildLearnedReadModel(rows: readonly LearningRow[]): LearnedReadModel {
  const sorted = [...rows].sort(newestFirst);
  const adopt = sorted.filter((r) => r.kind === "adopt_variant");
  const keepControl = sorted.filter((r) => r.kind === "keep_control");
  const unresolved = sorted.filter((r) => !r.conclusive);
  const demandHints = sorted.filter((r) => r.demandObjectId).map((r) => ({ demandObjectId: r.demandObjectId!, experimentKey: r.experimentKey, signal: r.hypothesisOutcome, decisionId: r.decisionId }));
  const plannerHints = [...adopt, ...keepControl]
    .filter((r): r is LearningRow & { area: ExperimentArea } => r.area !== null)
    .map((r) => ({ area: r.area, surface: r.surface, experimentKey: r.experimentKey, guidance: r.kind === "adopt_variant" ? `Reuse the winning treatment on ${r.surface}.` : `Do not repeat the refuted treatment on ${r.surface}.` }));
  const byArea = ALL_AREAS.map((area) => ({ area, conclusive: sorted.filter((r) => r.area === area && r.conclusive).length, unresolved: sorted.filter((r) => r.area === area && !r.conclusive).length }));
  return { total: sorted.length, adopt, keepControl, unresolved, demandHints, plannerHints, prioritisation: { byArea, areasWithNoEvidence: byArea.filter((a) => a.conclusive === 0 && a.unresolved === 0).map((a) => a.area) } };
}
