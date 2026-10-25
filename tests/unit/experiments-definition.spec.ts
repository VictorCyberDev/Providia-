import { expect, test } from "@playwright/test";
import { ExperimentRefusal, assertStartable, declaredMetrics, parseDefinition, validateDefinition, variantAccessibilityProblems, canonicalJson, MIN_DURATION_DAYS, MIN_SAMPLE_PER_VARIANT } from "../../src/domain/experiments/definition";
import { baseDefinition, clone } from "./experiments-fixture";

const codes = (input: unknown) => {
  const r = parseDefinition(input);
  return r.ok ? [] : r.issues.map((i) => i.code);
};

test.describe("experiments: refusal of incomplete experiments (pre-registration)", () => {
  test("a complete definition is accepted", () => {
    const r = parseDefinition(baseDefinition());
    expect(r.ok).toBe(true);
    expect(assertStartable(baseDefinition()).key).toBe("exp-cta-label");
    expect(declaredMetrics(baseDefinition()).sort()).toEqual(["bounced", "signup_started"]);
  });

  test("no hypothesis (missing, blank or token) is refused: no 'invent the hypothesis later'", () => {
    const noHyp = clone(baseDefinition()) as Record<string, unknown>;
    delete noHyp.hypothesis;
    expect(codes(noHyp)).toContain("missing_hypothesis");
    const blank = clone(baseDefinition());
    blank.hypothesis.statement = "   ";
    expect(codes(blank)).toContain("missing_hypothesis");
    const tiny = clone(baseDefinition());
    tiny.hypothesis.statement = "it will work";
    expect(codes(tiny)).toContain("missing_hypothesis");
    const noPrediction = clone(baseDefinition()) as { hypothesis: Record<string, unknown> };
    delete noPrediction.hypothesis.prediction;
    expect(codes(noPrediction)).toContain("missing_hypothesis");
    const zeroEffect = clone(baseDefinition());
    zeroEffect.hypothesis.prediction.minEffect = 0;
    expect(codes(zeroEffect)).toContain("missing_hypothesis");
  });

  test("no primary metric is refused", () => {
    const d = clone(baseDefinition()) as Record<string, unknown>;
    delete d.primaryMetric;
    expect(codes(d)).toContain("missing_primary_metric");
    const bad = clone(baseDefinition());
    bad.primaryMetric.key = "Not A Key";
    expect(codes(bad)).toContain("missing_primary_metric");
  });

  test("no guardrail is refused", () => {
    expect(codes(baseDefinition({ guardrails: [] }))).toContain("missing_guardrail");
    const d = clone(baseDefinition()) as Record<string, unknown>;
    delete d.guardrails;
    expect(codes(d)).toContain("missing_guardrail");
  });

  test("a guardrail must carry a threshold and a minimum exposure", () => {
    const d = clone(baseDefinition()) as { guardrails: Array<Record<string, unknown>> };
    delete d.guardrails[0]!.maxAbsoluteHarm;
    expect(codes(d)).toContain("missing_guardrail");
    const e = clone(baseDefinition());
    e.guardrails[0]!.minExposurePerVariant = 10;
    expect(codes(e)).toContain("missing_guardrail");
  });

  test("minimum sample below the floor is refused; planned sample cannot be below the minimum", () => {
    const d = clone(baseDefinition());
    d.sample.minPerVariant = MIN_SAMPLE_PER_VARIANT - 1;
    d.sample.plannedPerVariant = 500;
    expect(codes(d)).toContain("sample_too_small");
    const e = clone(baseDefinition());
    e.sample.plannedPerVariant = e.sample.minPerVariant - 1;
    expect(codes(e)).toContain("bad_sample_plan");
    const none = clone(baseDefinition()) as { sample: Record<string, unknown> };
    delete none.sample.minPerVariant;
    expect(codes(none).length).toBeGreaterThan(0);
  });

  test("minimum duration below one weekly cycle is refused; max cannot be below min", () => {
    const d = clone(baseDefinition());
    d.sample.minDurationDays = MIN_DURATION_DAYS - 1;
    expect(codes(d)).toContain("duration_too_short");
    const e = clone(baseDefinition());
    e.sample.maxDurationDays = 3;
    expect(codes(e)).toContain("bad_sample_plan");
  });

  test("ExperimentRefusal carries every issue and assertStartable throws it", () => {
    const d = clone(baseDefinition());
    d.guardrails = [];
    d.sample.minDurationDays = 1;
    expect(() => assertStartable(d)).toThrow(ExperimentRefusal);
    try {
      assertStartable(d);
    } catch (e) {
      expect((e as ExperimentRefusal).issues.map((i) => i.code).sort()).toEqual(["duration_too_short", "missing_guardrail"]);
    }
  });

  test("unknown keys are rejected (strict schema), so nothing unreviewed rides along", () => {
    const d = { ...clone(baseDefinition()), autoShip: true };
    expect(parseDefinition(d).ok).toBe(false);
  });

  test("variants: exactly one control, unique keys, truthful metadata", () => {
    const noControl = clone(baseDefinition());
    noControl.variants[0]!.isControl = false;
    expect(codes(noControl)).toContain("variant_set");
    const dup = clone(baseDefinition());
    dup.variants[1]!.key = "control";
    expect(codes(dup)).toContain("variant_set");
    const truth = clone(baseDefinition());
    truth.variants[1]!.changesTruth = true;
    expect(codes(truth)).toContain("variant_truth");
    const privacy = clone(baseDefinition());
    privacy.variants[1]!.privacy.collectsNewPersonalData = true;
    expect(codes(privacy)).toContain("variant_privacy");
    const noTouch = clone(baseDefinition());
    noTouch.variants[1]!.touches = [];
    expect(codes(noTouch)).toContain("variant_touches");
    const controlTouch = clone(baseDefinition());
    controlTouch.variants[0]!.touches = ["copy.cta_label"];
    expect(codes(controlTouch)).toContain("variant_touches");
    const one = clone(baseDefinition());
    one.variants = one.variants.slice(0, 1);
    expect(parseDefinition(one).ok).toBe(false);
  });

  test("accessibility: a variant may not remove focus indicators, labels, keyboard order or contrast", () => {
    for (const k of ["keepsFocusIndicators", "keepsAccessibleLabels", "keepsKeyboardOrder", "keepsContrast"] as const) {
      const d = clone(baseDefinition());
      d.variants[1]!.a11y[k] = false;
      expect(codes(d), k).toContain("variant_accessibility");
      expect(variantAccessibilityProblems(d.variants[1]!)).toHaveLength(1);
    }
    // an undeclared accessibility block is refused at the schema, not assumed fine
    const missing = clone(baseDefinition()) as { variants: Array<Record<string, unknown>> };
    delete missing.variants[1]!.a11y;
    expect(codes(missing)).toContain("variant_accessibility");
    const partial = clone(baseDefinition()) as { variants: Array<{ a11y: Record<string, unknown> }> };
    delete partial.variants[1]!.a11y.keepsContrast;
    expect(codes(partial)).toContain("variant_accessibility");
  });

  test("messaging surfaces need a trust guardrail; pricing presentation needs billing opt-in and a clarity guardrail", () => {
    const reminder = baseDefinition({ surface: "reminder.timing" });
    reminder.variants[1]!.touches = ["reminder.timing"];
    expect(codes(reminder)).toContain("missing_trust_guardrail");
    reminder.guardrails.push({ key: "unsub_guard", kind: "trust", metric: "unsubscribed", description: "Unsubscribe rate", maxAbsoluteHarm: 0.005, minExposurePerVariant: 200 });
    expect(parseDefinition(reminder).ok).toBe(true);

    const pricing = baseDefinition({ surface: "pricing.presentation" });
    pricing.variants[1]!.touches = ["pricing.presentation"];
    expect(codes(pricing)).toContain("billing_opt_in_required");
    pricing.billingOptIn = { by: "billing-owner", reference: "BILL-1", at: "2026-10-25" };
    expect(parseDefinition(pricing).ok).toBe(true); // has a product_clarity guardrail from the base
    pricing.guardrails = [{ key: "unsub_guard", kind: "trust", metric: "unsubscribed", description: "x", maxAbsoluteHarm: 0.005, minExposurePerVariant: 200 }];
    expect(codes(pricing)).toContain("missing_clarity_guardrail");
  });

  test("sequential looks need a pre-registered spending rule, and a rule needs at least two looks", () => {
    expect(codes(baseDefinition({ alpha: { level: 0.05, spending: "none", maxLooks: 3 } }))).toContain("sequential_plan");
    expect(codes(baseDefinition({ alpha: { level: 0.05, spending: "obrien_fleming", maxLooks: 1 } }))).toContain("sequential_plan");
    expect(parseDefinition(baseDefinition({ alpha: { level: 0.05, spending: "obrien_fleming", maxLooks: 4 } })).ok).toBe(true);
  });

  test("layer range and metric collisions are refused", () => {
    expect(codes(baseDefinition({ layer: { key: "layer-landing", start: 5000, end: 5000 } }))).toContain("layer_range");
    expect(codes(baseDefinition({ secondaryMetrics: [{ key: "signup_started", description: "dup" }] }))).toContain("metric_collision");
  });

  test("validateDefinition is the same gate on an already-typed value", () => {
    expect(validateDefinition(baseDefinition())).toEqual([]);
    expect(validateDefinition(baseDefinition({ surface: "auth.flow" })).map((i) => i.code)).toContain("denied_surface");
  });

  test("canonicalJson is key-order independent (used to freeze and hash a definition)", () => {
    expect(canonicalJson({ b: 1, a: { d: [2, 1], c: undefined } })).toBe(canonicalJson({ a: { d: [2, 1] }, b: 1 }));
    expect(canonicalJson({ a: 1 })).not.toBe(canonicalJson({ a: 2 }));
  });
});
