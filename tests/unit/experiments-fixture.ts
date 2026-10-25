import type { ExperimentDefinition } from "../../src/domain/experiments/definition";

const a11y = { keepsFocusIndicators: true, keepsAccessibleLabels: true, keepsKeyboardOrder: true, keepsContrast: true };

/** A complete, valid, pre-registrable definition. Tests clone and break one thing at a time. */
export function baseDefinition(over: Partial<ExperimentDefinition> = {}): ExperimentDefinition {
  const def: ExperimentDefinition = {
    key: "exp-cta-label",
    name: "CTA label",
    hypothesis: {
      statement: "A benefit-led call to action label increases sign-up starts among new visitors.",
      prediction: { direction: "increase", minEffect: 0.01 },
    },
    surface: "copy.cta_label",
    unit: "anonymous",
    layer: { key: "layer-landing", start: 0, end: 5000 },
    salt: "salt-abcdef12",
    population: {},
    variants: [
      { key: "control", label: "Start", weight: 1, isControl: true, touches: [], params: {}, a11y, privacy: { collectsNewPersonalData: false }, changesTruth: false },
      { key: "benefit", label: "Find my scholarship", weight: 1, isControl: false, touches: ["copy.cta_label"], params: { label: "Find my scholarship" }, a11y, privacy: { collectsNewPersonalData: false }, changesTruth: false },
    ],
    primaryMetric: { key: "signup_started", description: "Started sign-up" },
    secondaryMetrics: [],
    guardrails: [{ key: "bounce_guard", kind: "product_clarity", metric: "bounced", description: "Bounce rate", maxAbsoluteHarm: 0.02, minExposurePerVariant: 100 }],
    sample: { minPerVariant: 1000, plannedPerVariant: 1000, minDurationDays: 7, maxDurationDays: 28 },
    alpha: { level: 0.05, spending: "none", maxLooks: 1 },
    ...over,
  };
  return def;
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
