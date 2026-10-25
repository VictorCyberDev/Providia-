/**
 * Experiment analysis: pure, deterministic, conservative (M28).
 *
 * Returns a recommendation (ship | stop | extend | inconclusive) WITH the numbers and the reasons. Rules, in order:
 *   1. Corrupt counts or a sample-ratio mismatch invalidate the experiment: stop (blocking). A broken split means no number is trustworthy.
 *   2. A guardrail breach stops the experiment (blocking), whatever the primary metric says.
 *   3. Below the pre-registered minimum sample per variant OR minimum duration: extend. Never a winner.
 *   4. Before the planned sample (the fixed horizon): with NO pre-registered alpha-spending rule the only answer is extend
 *      (no peeking-based early wins). With an O'Brien-Fleming-type rule, an interim look must clear the stricter spent alpha.
 *   5. At the horizon: significant improvement in the PRE-REGISTERED direction, lower CI bound above zero, observed gain at
 *      least the pre-registered minimum effect, and every guardrail positively clear -> ship. Significant harm -> stop.
 *      Otherwise inconclusive (or extend while the maximum duration has not been reached and something is merely unmeasured).
 * Multiple treatments are compared to control with a Bonferroni split of the available alpha.
 */
import type { ExperimentDefinition } from "./definition";
import { evaluateGuardrails, guardrailsClear, stopRule, type GuardrailEvaluation, type GuardrailObservation } from "./guardrails";
import { alphaForLook, sampleRatioMismatch, twoProportionTest, type SrmResult, type TwoProportionResult } from "./stats";

export type Recommendation = "ship" | "stop" | "extend" | "inconclusive";

export interface ArmCounts {
  exposed: number;
  converted: number;
}

export interface AnalysisInput {
  definition: ExperimentDefinition;
  /** ISO timestamp the experiment entered `running`. */
  startedAt: string;
  /** ISO timestamp of this look. Injected, never read from the clock here. */
  asOf: string;
  /** Primary-metric counts per variant key (units exposed, units that converted after exposure). */
  arms: Record<string, ArmCounts | undefined>;
  guardrails: readonly GuardrailObservation[];
  /** Information fraction of the previous recorded look (0 when none): needed to spend alpha incrementally. */
  previousInformationFraction?: number;
  srmAlpha?: number;
}

export interface Comparison {
  variant: string;
  control: { exposed: number; converted: number; rate: number };
  treatment: { exposed: number; converted: number; rate: number };
  /** treatment minus control. */
  diff: number;
  /** Gain in the pre-registered direction (positive is good). */
  improvement: number;
  relativeLift: number | null;
  z: number;
  pValue: number;
  alphaUsed: number;
  ci: { low: number; high: number; level: number };
  /** CI of the improvement (flipped when the prediction is "decrease"). */
  improvementCi: { low: number; high: number };
  significant: boolean;
  direction: "improved" | "harmed" | "none";
  reachesMinEffect: boolean;
}

export type ReasonCode =
  | "data_integrity"
  | "srm"
  | "guardrail_breached"
  | "below_min_sample"
  | "below_min_duration"
  | "peeking_blocked"
  | "interim_not_significant"
  | "interim_win"
  | "interim_harm"
  | "significant_win"
  | "significant_harm"
  | "effect_below_minimum"
  | "not_significant"
  | "guardrail_not_clear"
  | "max_duration_reached";

export interface AnalysisResult {
  recommendation: Recommendation;
  /** True when only `stop` may be recorded as the decision (invalid data or breached guardrail). */
  blocking: boolean;
  winner: string | null;
  reasonCodes: ReasonCode[];
  reasons: string[];
  elapsedDays: number;
  /** min over variants of exposed / plannedPerVariant, capped at 1. */
  informationFraction: number;
  isInterim: boolean;
  alpha: { level: number; availableThisLook: number; perComparison: number; rule: "none" | "obrien_fleming" };
  srm: SrmResult | null;
  comparisons: Comparison[];
  guardrails: GuardrailEvaluation[];
  counts: Record<string, ArmCounts>;
}

const DAY = 86_400_000;

function result(base: Omit<AnalysisResult, "reasons">, reasons: string[]): AnalysisResult {
  return { ...base, reasons };
}

export function analyzeExperiment(input: AnalysisInput): AnalysisResult {
  const { definition: def } = input;
  const control = def.variants.find((v) => v.isControl);
  if (!control) throw new Error("definition has no control variant");
  const keys = def.variants.map((v) => v.key);
  const reasonCodes: ReasonCode[] = [];
  const reasons: string[] = [];
  const add = (c: ReasonCode, m: string) => {
    reasonCodes.push(c);
    reasons.push(m);
  };

  const elapsedDays = Math.max(0, (Date.parse(input.asOf) - Date.parse(input.startedAt)) / DAY);
  const counts: Record<string, ArmCounts> = {};
  for (const k of keys) counts[k] = input.arms[k] ? { ...input.arms[k]! } : { exposed: 0, converted: 0 };
  const planned = def.sample.plannedPerVariant;
  const informationFraction = Math.min(1, Math.min(...keys.map((k) => counts[k]!.exposed)) / planned);
  const rule = def.alpha.spending;
  const prevT = input.previousInformationFraction ?? 0;

  const base = {
    recommendation: "extend" as Recommendation,
    blocking: false,
    winner: null as string | null,
    reasonCodes,
    elapsedDays,
    informationFraction,
    isInterim: false,
    alpha: { level: def.alpha.level, availableThisLook: 0, perComparison: 0, rule },
    srm: null as SrmResult | null,
    comparisons: [] as Comparison[],
    guardrails: [] as GuardrailEvaluation[],
    counts,
  };

  // 1. Data integrity: unknown variant keys or impossible counts.
  const unknown = Object.keys(input.arms).filter((k) => !keys.includes(k));
  const corrupt = keys.filter((k) => {
    const c = counts[k]!;
    return !Number.isInteger(c.exposed) || !Number.isInteger(c.converted) || c.exposed < 0 || c.converted < 0 || c.converted > c.exposed;
  });
  if (unknown.length || corrupt.length) {
    add("data_integrity", `Counts are inconsistent (${[...unknown.map((k) => `unknown variant ${k}`), ...corrupt.map((k) => `impossible counts for ${k}`)].join("; ")}). Nothing can be concluded.`);
    return result({ ...base, recommendation: "stop", blocking: true }, reasons);
  }

  // 2. Sample ratio mismatch (checked once there is enough traffic for it to mean something).
  const observed = keys.map((k) => counts[k]!.exposed);
  const total = observed.reduce((a, b) => a + b, 0);
  const srm = total >= 100 ? sampleRatioMismatch(observed, def.variants.map((v) => v.weight), { alpha: input.srmAlpha }) : null;
  base.srm = srm;
  if (srm?.mismatch) {
    add("srm", `Sample ratio mismatch: exposures ${keys.map((k, i) => `${k}=${observed[i]}`).join(", ")} against planned weights ${def.variants.map((v) => v.weight).join(":")} (chi-square ${srm.chiSquare.toFixed(2)}, df ${srm.df}, p=${srm.pValue.toExponential(2)}). Assignment or logging is broken; results are invalid.`);
    return result({ ...base, recommendation: "stop", blocking: true }, reasons);
  }

  // 3. Guardrails: breach stops everything.
  const gEvals = evaluateGuardrails(def, input.guardrails);
  base.guardrails = gEvals;
  const stop = stopRule(gEvals);
  if (stop.stop) {
    for (const b of stop.breaches) add("guardrail_breached", b.message);
    return result({ ...base, recommendation: "stop", blocking: true }, reasons);
  }

  // 4. Minimum sample and duration: never a winner below them.
  const below = keys.filter((k) => counts[k]!.exposed < def.sample.minPerVariant);
  const tooShort = elapsedDays < def.sample.minDurationDays;
  const maxReached = elapsedDays >= def.sample.maxDurationDays;
  if (below.length || tooShort) {
    if (below.length) add("below_min_sample", `Below the pre-registered minimum of ${def.sample.minPerVariant} exposed units per variant (${below.map((k) => `${k}=${counts[k]!.exposed}`).join(", ")}). No result can be declared.`);
    if (tooShort) add("below_min_duration", `Only ${elapsedDays.toFixed(1)} of the minimum ${def.sample.minDurationDays} days have elapsed.`);
    if (maxReached) {
      add("max_duration_reached", `The maximum duration of ${def.sample.maxDurationDays} days was reached without the minimum sample: underpowered, inconclusive.`);
      return result({ ...base, recommendation: "inconclusive" }, reasons);
    }
    return result({ ...base, recommendation: "extend" }, reasons);
  }

  // 5. Horizon logic.
  const atHorizon = keys.every((k) => counts[k]!.exposed >= planned) || maxReached;
  const isInterim = !atHorizon;
  base.isInterim = isInterim;

  if (isInterim && rule === "none") {
    add("peeking_blocked", `Planned sample (${planned} per variant) not reached and no alpha-spending rule was pre-registered: interim results are not actionable, so no early win or loss is declared.`);
    return result({ ...base, recommendation: "extend" }, reasons);
  }

  const alphaTotal = def.alpha.level;
  const available = rule === "none" ? alphaTotal : alphaForLook(informationFraction, prevT, alphaTotal);
  const comparisonsN = def.variants.length - 1;
  const perComparison = available / comparisonsN;
  base.alpha = { level: alphaTotal, availableThisLook: available, perComparison, rule };

  const dir = def.hypothesis.prediction.direction === "increase" ? 1 : -1;
  const minEffect = def.hypothesis.prediction.minEffect;
  const cc = counts[control.key]!;
  const comparisons: Comparison[] = [];
  for (const v of def.variants) {
    if (v.isControl) continue;
    const tc = counts[v.key]!;
    const alphaUsed = Math.min(0.999, Math.max(perComparison, 1e-12));
    const t: TwoProportionResult = twoProportionTest({ n: cc.exposed, x: cc.converted }, { n: tc.exposed, x: tc.converted }, { alpha: alphaUsed });
    const improvement = dir * t.diff;
    const impCi = dir === 1 ? { low: t.ci.low, high: t.ci.high } : { low: -t.ci.high, high: -t.ci.low };
    const significant = t.pValue < alphaUsed;
    comparisons.push({
      variant: v.key,
      control: { exposed: cc.exposed, converted: cc.converted, rate: t.p1 },
      treatment: { exposed: tc.exposed, converted: tc.converted, rate: t.p2 },
      diff: t.diff,
      improvement,
      relativeLift: t.relativeLift,
      z: t.z,
      pValue: t.pValue,
      alphaUsed,
      ci: t.ci,
      improvementCi: impCi,
      significant,
      direction: !significant ? "none" : improvement > 0 ? "improved" : "harmed",
      reachesMinEffect: improvement >= minEffect,
    });
  }
  base.comparisons = comparisons;

  const wins = comparisons.filter((c) => c.direction === "improved" && c.improvementCi.low > 0 && c.reachesMinEffect);
  const smallWins = comparisons.filter((c) => c.direction === "improved" && !wins.includes(c));
  const harms = comparisons.filter((c) => c.direction === "harmed");
  const gClear = guardrailsClear(gEvals);
  const pct = (v: number) => `${(v * 100).toFixed(2)} pp`;
  const describe = (c: Comparison) => `${c.variant}: ${(c.treatment.rate * 100).toFixed(2)}% vs control ${(c.control.rate * 100).toFixed(2)}% (diff ${pct(c.diff)}, ${((1 - c.ci.level) * 100).toFixed(2)}% two-sided CI ${pct(c.ci.low)} to ${pct(c.ci.high)}, z=${c.z.toFixed(3)}, p=${c.pValue.toExponential(2)} vs alpha ${c.alphaUsed.toExponential(2)})`;

  if (isInterim) {
    // An interim look can end the experiment only through the pre-registered spending rule.
    if (wins.length && gClear) {
      const best = [...wins].sort((a, b) => b.improvement - a.improvement)[0]!;
      add("interim_win", `Interim look at ${(informationFraction * 100).toFixed(0)}% of the planned sample cleared the O'Brien-Fleming spending boundary. ${describe(best)}.`);
      return result({ ...base, recommendation: "ship", winner: best.variant }, reasons);
    }
    if (harms.length) {
      add("interim_harm", `Interim look shows significant harm on the primary metric at the spending boundary. ${describe(harms[0]!)}.`);
      return result({ ...base, recommendation: "stop" }, reasons);
    }
    add("interim_not_significant", `Interim look at ${(informationFraction * 100).toFixed(0)}% of the planned sample did not clear the spending boundary (alpha ${available.toExponential(2)} available this look).`);
    return result({ ...base, recommendation: "extend" }, reasons);
  }

  // At the horizon.
  if (maxReached && !keys.every((k) => counts[k]!.exposed >= planned)) add("max_duration_reached", `Maximum duration of ${def.sample.maxDurationDays} days reached with less than the planned sample; analysed at the achieved sample.`);
  if (wins.length) {
    const best = [...wins].sort((a, b) => b.improvement - a.improvement)[0]!;
    if (gClear) {
      add("significant_win", `Significant improvement in the pre-registered direction, interval above zero and at least the minimum effect of ${pct(minEffect)}. ${describe(best)}.`);
      return result({ ...base, recommendation: "ship", winner: best.variant }, reasons);
    }
    add("guardrail_not_clear", `The primary metric improved (${describe(best)}) but not every guardrail is positively clear: ${gEvals.filter((e) => e.status === "unmeasured" || e.status === "insufficient_data").map((e) => e.message).join(" ")}`);
    return result({ ...base, recommendation: maxReached ? "inconclusive" : "extend" }, reasons);
  }
  if (harms.length && !smallWins.length) {
    add("significant_harm", `A variant is significantly worse than control on the primary metric. ${describe(harms[0]!)}.`);
    return result({ ...base, recommendation: "stop" }, reasons);
  }
  if (smallWins.length) {
    add("effect_below_minimum", `Significant, but the observed gain is below the pre-registered minimum effect of ${pct(minEffect)} or the interval reaches zero. ${describe(smallWins[0]!)}.`);
    return result({ ...base, recommendation: "inconclusive" }, reasons);
  }
  add("not_significant", `No variant differs from control at alpha ${perComparison.toExponential(2)}. ${comparisons.map(describe).join("; ")}.`);
  return result({ ...base, recommendation: "inconclusive" }, reasons);
}
