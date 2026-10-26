/**
 * Guardrail evaluation and automatic stop rules (M28).
 *
 * Guardrails protect trust (complaint/report/unsubscribe rate), source quality, accessibility, privacy and product clarity.
 * Each one is PRE-REGISTERED with a metric, a maximum tolerated absolute harm and a minimum exposure per variant. After the
 * minimum exposure, a treatment whose rate exceeds the control's by more than the threshold has breached, and the experiment
 * must stop automatically. Fewer exposures than the minimum means `insufficient_data`; a metric with no data at all is
 * `unmeasured`. Neither is ever treated as "fine".
 */
import type { ExperimentDefinition, GuardrailDefinition, GuardrailKind } from "./definition";

export interface RateObservation {
  /** Exposed units in this variant (denominator). */
  n: number;
  /** Units that produced the guardrail event (numerator). */
  x: number;
}

export interface GuardrailObservation {
  guardrailKey: string;
  arms: Record<string, RateObservation | undefined>;
}

export type GuardrailStatus = "ok" | "watch" | "breached" | "insufficient_data" | "unmeasured";

export interface GuardrailEvaluation {
  guardrailKey: string;
  kind: GuardrailKind;
  metric: string;
  variant: string;
  status: GuardrailStatus;
  /** Treatment rate minus control rate, or null when unknown. */
  harm: number | null;
  threshold: number;
  control: RateObservation | null;
  treatment: RateObservation | null;
  message: string;
}

const rate = (o: RateObservation) => o.x / o.n;
const pp = (v: number) => `${(v * 100).toFixed(2)} pp`;

function evaluateOne(g: GuardrailDefinition, variant: string, control: RateObservation | undefined, treatment: RateObservation | undefined): GuardrailEvaluation {
  const base = { guardrailKey: g.key, kind: g.kind, metric: g.metric, variant, threshold: g.maxAbsoluteHarm, control: control ?? null, treatment: treatment ?? null };
  if (!control || !treatment || control.n <= 0 || treatment.n <= 0) {
    return { ...base, status: "unmeasured", harm: null, message: `Guardrail "${g.key}" has no data for ${variant} and control: unknown, not safe.` };
  }
  if (control.x > control.n || treatment.x > treatment.n || control.x < 0 || treatment.x < 0) {
    return { ...base, status: "unmeasured", harm: null, message: `Guardrail "${g.key}" has inconsistent counts for ${variant}: treated as unmeasured.` };
  }
  const harm = rate(treatment) - rate(control);
  if (control.n < g.minExposurePerVariant || treatment.n < g.minExposurePerVariant) {
    return { ...base, status: "insufficient_data", harm, message: `Guardrail "${g.key}" needs ${g.minExposurePerVariant} exposures per variant; ${variant}=${treatment.n}, control=${control.n}.` };
  }
  if (harm > g.maxAbsoluteHarm) {
    return { ...base, status: "breached", harm, message: `Guardrail "${g.key}" breached: ${variant} is ${pp(harm)} worse than control (limit ${pp(g.maxAbsoluteHarm)}).` };
  }
  if (harm > g.maxAbsoluteHarm / 2) {
    return { ...base, status: "watch", harm, message: `Guardrail "${g.key}" is within limit but above half of it: ${pp(harm)} vs ${pp(g.maxAbsoluteHarm)}.` };
  }
  return { ...base, status: "ok", harm, message: `Guardrail "${g.key}" ok: ${pp(harm)} vs limit ${pp(g.maxAbsoluteHarm)}.` };
}

/** One evaluation per (guardrail, treatment variant). Lower is better for every guardrail metric (they count harms). */
export function evaluateGuardrails(def: Pick<ExperimentDefinition, "guardrails" | "variants">, data: readonly GuardrailObservation[]): GuardrailEvaluation[] {
  const control = def.variants.find((v) => v.isControl)?.key;
  if (!control) throw new Error("definition has no control variant");
  const out: GuardrailEvaluation[] = [];
  for (const g of def.guardrails) {
    const obs = data.find((d) => d.guardrailKey === g.key);
    for (const v of def.variants) {
      if (v.isControl) continue;
      out.push(evaluateOne(g, v.key, obs?.arms[control], obs?.arms[v.key]));
    }
  }
  return out;
}

export interface StopDecision {
  stop: boolean;
  /** Stable reason code: "guardrail_breached". */
  code: "guardrail_breached" | null;
  breaches: GuardrailEvaluation[];
}

/** The automatic stop rule: any breach stops the experiment. */
export function stopRule(evals: readonly GuardrailEvaluation[]): StopDecision {
  const breaches = evals.filter((e) => e.status === "breached");
  return { stop: breaches.length > 0, code: breaches.length > 0 ? "guardrail_breached" : null, breaches };
}

/** True only when every guardrail is positively `ok` or `watch` (measured, enough exposure, within limit). */
export const guardrailsClear = (evals: readonly GuardrailEvaluation[]): boolean => evals.length > 0 && evals.every((e) => e.status === "ok" || e.status === "watch");
