import { expect, test } from "@playwright/test";
import { analyzeExperiment, type AnalysisInput, type ArmCounts } from "../../src/domain/experiments/analysis";
import { evaluateGuardrails, guardrailsClear, stopRule } from "../../src/domain/experiments/guardrails";
import type { ExperimentDefinition } from "../../src/domain/experiments/definition";
import { baseDefinition, clone } from "./experiments-fixture";

const START = "2026-10-01T00:00:00.000Z";
const at = (days: number) => new Date(Date.parse(START) + days * 86_400_000).toISOString();

type Arms = Record<string, ArmCounts>;
const guard = (control: [number, number], benefit: [number, number], extra: Record<string, [number, number]> = {}) => [
  { guardrailKey: "bounce_guard", arms: { control: { n: control[0], x: control[1] }, benefit: { n: benefit[0], x: benefit[1] }, ...Object.fromEntries(Object.entries(extra).map(([k, v]) => [k, { n: v[0], x: v[1] }])) } },
];

function run(over: { def?: ExperimentDefinition; days?: number; arms: Arms; guardrails?: AnalysisInput["guardrails"]; prev?: number }) {
  const def = over.def ?? baseDefinition();
  return analyzeExperiment({
    definition: def,
    startedAt: START,
    asOf: at(over.days ?? 14),
    arms: over.arms,
    guardrails: over.guardrails ?? guard([1000, 200], [1000, 205]),
    previousInformationFraction: over.prev,
  });
}

const win: Arms = { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1000, converted: 140 } };

test.describe("experiments: analysis recommendation", () => {
  test("ship at the planned sample: significant, interval above zero, above the minimum effect, guardrails clear", () => {
    const r = run({ arms: win });
    expect(r.recommendation).toBe("ship");
    expect(r.winner).toBe("benefit");
    expect(r.blocking).toBe(false);
    expect(r.reasonCodes).toEqual(["significant_win"]);
    const c = r.comparisons[0]!;
    expect(c.diff).toBeCloseTo(0.04, 12);
    expect(c.improvement).toBeCloseTo(0.04, 12);
    // pooled .12; se=sqrt(.12*.88*.002)=.014533; z=(.04-.001)/.014533=2.6836; two-sided p=.00729
    expect(c.z).toBeCloseTo(2.6836, 3);
    expect(c.pValue).toBeCloseTo(0.00729, 4);
    expect(c.improvementCi.low).toBeGreaterThan(0);
    expect(c.alphaUsed).toBeCloseTo(0.05, 12);
    expect(r.reasons[0]).toMatch(/Significant improvement/);
    expect(r.isInterim).toBe(false);
    expect(r.srm?.mismatch).toBe(false);
    expect(r.guardrails[0]!.status).toBe("ok");
  });

  test("never a winner below the minimum sample, however large the effect", () => {
    const r = run({ arms: { control: { exposed: 500, converted: 50 }, benefit: { exposed: 500, converted: 300 } } });
    expect(r.recommendation).toBe("extend");
    expect(r.winner).toBeNull();
    expect(r.reasonCodes).toContain("below_min_sample");
    expect(r.comparisons).toEqual([]);
  });

  test("property: no input with fewer exposed units than the minimum in ANY variant can ever ship", () => {
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return seed % n;
    };
    for (let i = 0; i < 400; i++) {
      const nc = 1 + rnd(2500);
      const nb = 1 + rnd(2500);
      const arms: Arms = { control: { exposed: nc, converted: rnd(nc + 1) }, benefit: { exposed: nb, converted: rnd(nb + 1) } };
      const r = run({ arms, days: 14 + rnd(40), guardrails: guard([nc, 0], [nb, 0]) });
      if (nc < 1000 || nb < 1000) {
        expect(r.recommendation, JSON.stringify(arms)).not.toBe("ship");
        expect(r.winner).toBeNull();
      }
    }
  });

  test("never a winner below the minimum duration", () => {
    const r = run({ arms: win, days: 3 });
    expect(r.recommendation).toBe("extend");
    expect(r.reasonCodes).toContain("below_min_duration");
    expect(r.winner).toBeNull();
    expect(run({ arms: win, days: 6.99 }).recommendation).toBe("extend");
    expect(run({ arms: win, days: 7 }).recommendation).toBe("ship");
  });

  test("the maximum duration without the minimum sample is inconclusive (underpowered), not extend forever", () => {
    const r = run({ arms: { control: { exposed: 300, converted: 30 }, benefit: { exposed: 300, converted: 60 } }, days: 29 });
    expect(r.recommendation).toBe("inconclusive");
    expect(r.reasonCodes).toEqual(expect.arrayContaining(["below_min_sample", "max_duration_reached"]));
  });

  test("no peeking: before the planned sample and without a spending rule, a lucky early gap is not actionable", () => {
    const def = baseDefinition();
    def.sample.plannedPerVariant = 4000; // min 1000, planned 4000
    const r = run({ def, arms: { control: { exposed: 1500, converted: 150 }, benefit: { exposed: 1500, converted: 300 } } });
    expect(r.recommendation).toBe("extend");
    expect(r.winner).toBeNull();
    expect(r.reasonCodes).toEqual(["peeking_blocked"]);
    expect(r.isInterim).toBe(true);
    // the same data, harm direction: also not actionable without a registered rule
    const harm = run({ def, arms: { control: { exposed: 1500, converted: 300 }, benefit: { exposed: 1500, converted: 150 } } });
    expect(harm.recommendation).toBe("extend");
    expect(harm.reasonCodes).toEqual(["peeking_blocked"]);
  });

  test("with a pre-registered O'Brien-Fleming rule, an interim look needs the stricter spent alpha", () => {
    const def = baseDefinition({ alpha: { level: 0.05, spending: "obrien_fleming", maxLooks: 4 } });
    def.sample.plannedPerVariant = 2000;
    // t = 0.5: alpha for this look = 0.0055746. Gap 100 vs 140: p = 0.0073 > 0.0056 -> not significant yet.
    const near = run({ def, arms: win });
    expect(near.isInterim).toBe(true);
    expect(near.informationFraction).toBeCloseTo(0.5, 12);
    expect(near.alpha.availableThisLook).toBeCloseTo(0.0055746, 6);
    expect(near.recommendation).toBe("extend");
    expect(near.reasonCodes).toEqual(["interim_not_significant"]);
    // 100 vs 180: z ~ 5.1, far beyond the boundary -> an early ship is allowed because the rule was pre-registered
    const strong = run({ def, arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1000, converted: 180 } } });
    expect(strong.recommendation).toBe("ship");
    expect(strong.reasonCodes).toEqual(["interim_win"]);
    expect(strong.winner).toBe("benefit");
    // still never below the minimum sample, even with a spending rule
    const tooEarly = run({ def, arms: { control: { exposed: 900, converted: 90 }, benefit: { exposed: 900, converted: 400 } } });
    expect(tooEarly.recommendation).toBe("extend");
    expect(tooEarly.reasonCodes).toContain("below_min_sample");
    // a significant harm at an interim look stops it
    const harm = run({ def, arms: { control: { exposed: 1000, converted: 180 }, benefit: { exposed: 1000, converted: 100 } } });
    expect(harm.recommendation).toBe("stop");
    expect(harm.reasonCodes).toEqual(["interim_harm"]);
    expect(harm.blocking).toBe(false);
  });

  test("spent alpha is incremental: a later look has less left after an earlier look used some", () => {
    const def = baseDefinition({ alpha: { level: 0.05, spending: "obrien_fleming", maxLooks: 4 } });
    def.sample.plannedPerVariant = 2000;
    const first = run({ def, arms: win, prev: 0 });
    const second = run({ def, arms: win, prev: 0.25 });
    expect(second.alpha.availableThisLook).toBeLessThan(first.alpha.availableThisLook);
    expect(first.alpha.availableThisLook - second.alpha.availableThisLook).toBeCloseTo(0.0000886, 6);
  });

  test("at the horizon a spending rule uses the remaining alpha and ships on an ordinary significant win", () => {
    const def = baseDefinition({ alpha: { level: 0.05, spending: "obrien_fleming", maxLooks: 2 } });
    const r = run({ def, arms: win, prev: 0.5 });
    expect(r.isInterim).toBe(false);
    expect(r.alpha.availableThisLook).toBeCloseTo(0.0444254, 6);
    expect(r.recommendation).toBe("ship"); // p = 0.0073 < 0.0444
  });

  test("a significant gain below the pre-registered minimum effect is inconclusive, not a ship", () => {
    const def = baseDefinition();
    def.hypothesis.prediction.minEffect = 0.06;
    const r = run({ def, arms: win });
    expect(r.recommendation).toBe("inconclusive");
    expect(r.reasonCodes).toEqual(["effect_below_minimum"]);
    expect(r.winner).toBeNull();
  });

  test("no significant difference is inconclusive and says so with the numbers", () => {
    const r = run({ arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1000, converted: 108 } } });
    expect(r.recommendation).toBe("inconclusive");
    expect(r.reasonCodes).toEqual(["not_significant"]);
    expect(r.reasons[0]).toMatch(/p=/);
  });

  test("significant harm at the horizon stops (and is not blocking: it is a real finding)", () => {
    const r = run({ arms: { control: { exposed: 1000, converted: 140 }, benefit: { exposed: 1000, converted: 100 } } });
    expect(r.recommendation).toBe("stop");
    expect(r.reasonCodes).toEqual(["significant_harm"]);
    expect(r.blocking).toBe(false);
  });

  test("a pre-registered 'decrease' prediction treats a lower rate as the improvement", () => {
    const def = baseDefinition();
    def.hypothesis.prediction = { direction: "decrease", minEffect: 0.01 };
    const r = run({ def, arms: { control: { exposed: 1000, converted: 140 }, benefit: { exposed: 1000, converted: 100 } } });
    expect(r.recommendation).toBe("ship");
    expect(r.comparisons[0]!.improvement).toBeCloseTo(0.04, 12);
    expect(r.comparisons[0]!.diff).toBeCloseTo(-0.04, 12);
    const wrong = run({ def, arms: win });
    expect(wrong.recommendation).toBe("stop");
  });

  test("multiple treatments share the alpha (Bonferroni): p=0.0073 passes against 0.05 but not against 0.05/6", () => {
    const def = baseDefinition();
    for (let i = 0; i < 6; i++) {
      def.variants.push({ ...clone(def.variants[1]!), key: `t${i}`, label: `T${i}` });
    }
    const arms: Arms = { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1000, converted: 140 } };
    for (let i = 0; i < 6; i++) arms[`t${i}`] = { exposed: 1000, converted: 100 };
    def.variants = def.variants.slice(0, 8);
    const extra = Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [`t${i}`, [1000, 205] as [number, number]]));
    const r = run({ def, arms, guardrails: guard([1000, 200], [1000, 205], extra) });
    // 8 variants -> 7 comparisons; alpha per comparison = 0.05/7 = 0.00714 < p=0.00729 -> not significant
    expect(r.alpha.perComparison).toBeCloseTo(0.05 / 7, 12);
    expect(r.recommendation).not.toBe("ship");
  });

  test("a single-guardrail breach stops the experiment (blocking) even when the primary metric wins", () => {
    const r = run({ arms: win, guardrails: guard([1000, 100], [1000, 160]) }); // +6.0 pp against a 2.0 pp limit
    expect(r.recommendation).toBe("stop");
    expect(r.blocking).toBe(true);
    expect(r.reasonCodes).toEqual(["guardrail_breached"]);
    expect(r.winner).toBeNull();
    expect(r.reasons[0]).toMatch(/"bounce_guard" breached/);
  });

  test("an unmeasured or under-exposed guardrail blocks a ship (unknown is not safe) until the maximum duration", () => {
    const unmeasured = run({ arms: win, guardrails: [] });
    expect(unmeasured.recommendation).toBe("extend");
    expect(unmeasured.reasonCodes).toEqual(["guardrail_not_clear"]);
    expect(unmeasured.winner).toBeNull();
    const under = run({ arms: win, guardrails: guard([50, 1], [50, 1]) });
    expect(under.recommendation).toBe("extend");
    const late = run({ arms: win, guardrails: [], days: 30 });
    expect(late.recommendation).toBe("inconclusive");
  });

  test("a sample ratio mismatch invalidates everything (blocking stop), even with a huge win", () => {
    const r = run({ arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1250, converted: 400 } } });
    expect(r.recommendation).toBe("stop");
    expect(r.blocking).toBe(true);
    expect(r.reasonCodes).toEqual(["srm"]);
    expect(r.srm?.mismatch).toBe(true);
    expect(r.reasons[0]).toMatch(/Sample ratio mismatch/);
    expect(r.winner).toBeNull();
  });

  test("SRM respects the planned weights (a 1:3 plan with 1:3 traffic is healthy)", () => {
    const def = baseDefinition();
    def.variants[1]!.weight = 3;
    const r = run({ def, arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 3000, converted: 420 } }, guardrails: guard([1000, 200], [3000, 600]) });
    expect(r.srm?.mismatch).toBe(false);
  });

  test("corrupt counts stop the experiment as invalid data", () => {
    const over = run({ arms: { control: { exposed: 100, converted: 150 }, benefit: { exposed: 100, converted: 10 } } });
    expect(over.recommendation).toBe("stop");
    expect(over.blocking).toBe(true);
    expect(over.reasonCodes).toEqual(["data_integrity"]);
    const unknown = run({ arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1000, converted: 140 }, ghost: { exposed: 5, converted: 1 } } });
    expect(unknown.reasonCodes).toEqual(["data_integrity"]);
    const frac = run({ arms: { control: { exposed: 1000.5, converted: 100 }, benefit: { exposed: 1000, converted: 140 } } });
    expect(frac.reasonCodes).toEqual(["data_integrity"]);
  });

  test("no data at all is 'extend', never an error and never a winner", () => {
    const r = run({ arms: {}, guardrails: [], days: 10 });
    expect(r.recommendation).toBe("extend");
    expect(r.winner).toBeNull();
  });

  test("the analysis is pure: same input, same output, and it never reads the clock", () => {
    const a = run({ arms: win });
    const b = run({ arms: win });
    expect(b).toEqual(a);
    const later = analyzeExperiment({ definition: baseDefinition(), startedAt: START, asOf: at(14), arms: win, guardrails: guard([1000, 200], [1000, 205]) });
    expect(later).toEqual(a);
  });
});

test.describe("experiments: guardrail evaluation and stop rules", () => {
  const def = baseDefinition();

  test("ok, watch, breached, insufficient and unmeasured are distinguished", () => {
    const ev = (c: [number, number], t: [number, number]) => evaluateGuardrails(def, guard(c, t))[0]!;
    expect(ev([1000, 200], [1000, 205]).status).toBe("ok");
    expect(ev([1000, 200], [1000, 215]).status).toBe("watch"); // +1.5 pp is above half of the 2.0 pp limit
    expect(ev([1000, 200], [1000, 221]).status).toBe("breached"); // +2.1 pp
    expect(ev([1000, 200], [1000, 219]).status).toBe("watch"); // +1.9 pp is still inside the 2.0 pp limit
    expect(ev([60, 1], [60, 30]).status).toBe("insufficient_data"); // below the guardrail's own minimum exposure
    expect(evaluateGuardrails(def, [])[0]!.status).toBe("unmeasured");
    expect(evaluateGuardrails(def, [{ guardrailKey: "bounce_guard", arms: { control: { n: 1000, x: 5 } } }])[0]!.status).toBe("unmeasured");
    expect(evaluateGuardrails(def, [{ guardrailKey: "bounce_guard", arms: { control: { n: 1000, x: 5 }, benefit: { n: 1000, x: 2000 } } }])[0]!.status).toBe("unmeasured");
  });

  test("an improvement on a guardrail metric is fine (negative harm)", () => {
    const e = evaluateGuardrails(def, guard([1000, 300], [1000, 100]))[0]!;
    expect(e.status).toBe("ok");
    expect(e.harm).toBeCloseTo(-0.2, 12);
  });

  test("the automatic stop rule trips on any breach and names the guardrail", () => {
    const two = baseDefinition();
    two.guardrails.push({ key: "unsub_guard", kind: "trust", metric: "unsubscribed", description: "Unsubscribes", maxAbsoluteHarm: 0.005, minExposurePerVariant: 200 });
    const evals = evaluateGuardrails(two, [
      ...guard([1000, 200], [1000, 205]),
      { guardrailKey: "unsub_guard", arms: { control: { n: 1000, x: 2 }, benefit: { n: 1000, x: 12 } } },
    ]);
    const stop = stopRule(evals);
    expect(stop.stop).toBe(true);
    expect(stop.code).toBe("guardrail_breached");
    expect(stop.breaches.map((b) => b.guardrailKey)).toEqual(["unsub_guard"]);
    expect(stop.breaches[0]!.message).toMatch(/1\.00 pp worse than control/);
    expect(stopRule(evaluateGuardrails(two, [...guard([1000, 200], [1000, 205]), { guardrailKey: "unsub_guard", arms: { control: { n: 1000, x: 2 }, benefit: { n: 1000, x: 3 } } }])).stop).toBe(false);
  });

  test("every treatment variant is checked against the control", () => {
    const d = baseDefinition();
    d.variants.push({ ...clone(d.variants[1]!), key: "third", label: "Third" });
    const evals = evaluateGuardrails(d, guard([1000, 100], [1000, 100], { third: [1000, 200] }));
    expect(evals.map((e) => `${e.variant}:${e.status}`)).toEqual(["benefit:ok", "third:breached"]);
  });

  test("guardrailsClear needs positive evidence, so an empty or unmeasured set is not clear", () => {
    expect(guardrailsClear([])).toBe(false);
    expect(guardrailsClear(evaluateGuardrails(def, []))).toBe(false);
    expect(guardrailsClear(evaluateGuardrails(def, guard([1000, 200], [1000, 205])))).toBe(true);
  });

  test("all five guardrail kinds from the mandate are expressible", () => {
    const d = baseDefinition();
    d.guardrails = (["trust", "source_quality", "accessibility", "privacy", "product_clarity"] as const).map((kind) => ({
      key: `${kind}_guard`,
      kind,
      metric: `${kind}_events`,
      description: kind,
      maxAbsoluteHarm: 0.01,
      minExposurePerVariant: 100,
    }));
    expect(evaluateGuardrails(d, []).map((e) => e.kind)).toEqual(["trust", "source_quality", "accessibility", "privacy", "product_clarity"]);
  });
});
