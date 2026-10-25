import { expect, test } from "@playwright/test";
import { analyzeExperiment, type AnalysisResult } from "../../src/domain/experiments/analysis";
import { ALL_AREAS, buildLearnedReadModel, buildLearning, hypothesisOutcome, validateDecision, MIN_OVERRIDE_REASON, type LearningRow } from "../../src/domain/experiments/learning";
import { baseDefinition } from "./experiments-fixture";

const START = "2026-10-01T00:00:00.000Z";
const at = (days: number) => new Date(Date.parse(START) + days * 86_400_000).toISOString();
const okGuard = [{ guardrailKey: "bounce_guard", arms: { control: { n: 1000, x: 200 }, benefit: { n: 1000, x: 205 } } }];

const analyse = (control: number, benefit: number, over: { days?: number; guard?: typeof okGuard; def?: ReturnType<typeof baseDefinition> } = {}): AnalysisResult =>
  analyzeExperiment({
    definition: over.def ?? baseDefinition(),
    startedAt: START,
    asOf: at(over.days ?? 14),
    arms: { control: { exposed: 1000, converted: control }, benefit: { exposed: 1000, converted: benefit } },
    guardrails: over.guard ?? okGuard,
  });

const ship = analyse(100, 140);
const harm = analyse(140, 100);
const flat = analyse(100, 108);
const early = analyse(100, 140, { days: 3 });
const breach = analyse(100, 140, { guard: [{ guardrailKey: "bounce_guard", arms: { control: { n: 1000, x: 100 }, benefit: { n: 1000, x: 200 } } }] });

test.describe("experiments: decision rules", () => {
  test("fixtures are what the tests assume", () => {
    expect(ship.recommendation).toBe("ship");
    expect(harm.recommendation).toBe("stop");
    expect(flat.recommendation).toBe("inconclusive");
    expect(early.recommendation).toBe("extend");
    expect(breach.blocking).toBe(true);
  });

  test("ship is possible only when the analysis recommends it", () => {
    expect(validateDecision(ship, "ship")).toEqual([]);
    for (const a of [harm, flat, early, breach]) expect(validateDecision(a, "ship").map((i) => i.code)).toContain("ship_not_supported");
    // an override reason does not unlock ship
    expect(validateDecision(early, "ship", "I really, really want to ship this one now").map((i) => i.code)).toContain("ship_not_supported");
  });

  test("a blocking analysis (breached guardrail, SRM, corrupt data) can only be stopped", () => {
    expect(validateDecision(breach, "stop")).toEqual([]);
    for (const d of ["ship", "extend", "inconclusive"] as const) expect(validateDecision(breach, d, "x".repeat(40)).map((i) => i.code)).toContain("blocking_requires_stop");
  });

  test("deciding against the recommendation needs a written reason of at least 20 characters", () => {
    expect(validateDecision(early, "extend")).toEqual([]);
    expect(validateDecision(early, "stop").map((i) => i.code)).toEqual(["override_reason_required"]);
    expect(validateDecision(early, "stop", "too short").map((i) => i.code)).toEqual(["override_reason_required"]);
    expect(validateDecision(early, "stop", "x".repeat(MIN_OVERRIDE_REASON))).toEqual([]);
    expect(validateDecision(flat, "extend").map((i) => i.code)).toEqual(["override_reason_required"]);
    expect(validateDecision(flat, "inconclusive")).toEqual([]);
  });

  test("hypothesis outcome: only a clean ship supports it; only a significant primary harm refutes it", () => {
    expect(hypothesisOutcome(ship)).toBe("supported");
    expect(hypothesisOutcome(harm)).toBe("refuted");
    expect(hypothesisOutcome(flat)).toBe("inconclusive");
    expect(hypothesisOutcome(early)).toBe("inconclusive");
    expect(hypothesisOutcome(breach)).toBe("inconclusive"); // a guardrail stop never refutes the idea
  });
});

test.describe("experiments: learning artifacts", () => {
  const def = baseDefinition();

  test("a ship becomes a conclusive 'adopt' with the real numbers in the sentence", () => {
    const l = buildLearning(def, ship, "ship");
    expect(l.kind).toBe("adopt_variant");
    expect(l.conclusive).toBe(true);
    expect(l.winner).toBe("benefit");
    expect(l.hypothesisOutcome).toBe("supported");
    expect(l.area).toBe("conversion");
    expect(l.statement).toContain("4.00 pp");
    expect(l.statement).toContain("10.00%");
    expect(l.statement).toContain("14.00%");
    expect(l.statement).toContain("copy.cta_label");
    expect(l.statement).toContain("Hypothesis supported");
    expect(l.effect?.diff).toBeCloseTo(0.04, 12);
    expect(l.effect!.ciLow).toBeGreaterThan(0);
  });

  test("a significant harm becomes 'keep the control' (conclusive, refuted)", () => {
    const l = buildLearning(def, harm, "stop");
    expect(l.kind).toBe("keep_control");
    expect(l.conclusive).toBe(true);
    expect(l.hypothesisOutcome).toBe("refuted");
    expect(l.winner).toBeNull();
    expect(l.statement).toContain("Keep the control");
  });

  test("an inconclusive result says 'no conclusion' and explicitly NOT 'no effect'", () => {
    const l = buildLearning(def, flat, "inconclusive");
    expect(l.kind).toBe("no_conclusion");
    expect(l.conclusive).toBe(false);
    expect(l.statement).toMatch(/no conclusion/);
    expect(l.statement).toMatch(/not evidence of no effect/);
    expect(l.hypothesisOutcome).toBe("inconclusive");
  });

  test("extend is 'needs more data'; a guardrail stop and invalid data teach nothing about the primary metric", () => {
    expect(buildLearning(def, early, "extend").kind).toBe("needs_more_data");
    const g = buildLearning(def, breach, "stop");
    expect(g.kind).toBe("guardrail_stop");
    expect(g.conclusive).toBe(false);
    expect(g.winner).toBeNull();
    const srm = analyzeExperiment({
      definition: def,
      startedAt: START,
      asOf: at(14),
      arms: { control: { exposed: 1000, converted: 100 }, benefit: { exposed: 1300, converted: 400 } },
      guardrails: okGuard,
    });
    const i = buildLearning(def, srm, "stop");
    expect(i.kind).toBe("invalid_experiment");
    expect(i.statement).toMatch(/sample ratio mismatch/);
    expect(i.conclusive).toBe(false);
  });

  test("the demand object linked by the hypothesis travels with the artifact", () => {
    const withDemand = baseDefinition();
    withDemand.hypothesis.demandObjectId = "11111111-1111-4111-8111-111111111111";
    expect(buildLearning(withDemand, ship, "ship").demandObjectId).toBe("11111111-1111-4111-8111-111111111111");
    expect(buildLearning(def, ship, "ship").demandObjectId).toBeNull();
  });
});

const row = (over: Partial<LearningRow>): LearningRow => ({
  experimentKey: "e1",
  area: "conversion",
  surface: "copy.cta_label",
  kind: "adopt_variant",
  statement: "s",
  conclusive: true,
  hypothesisOutcome: "supported",
  demandObjectId: null,
  decisionId: "d1",
  decidedAt: "2026-10-20T00:00:00Z",
  ...over,
});

test.describe("experiments: the 'what we learned' read model", () => {
  test("no experiments: nothing is known, and every area says so", () => {
    const m = buildLearnedReadModel([]);
    expect(m.total).toBe(0);
    expect(m.adopt).toEqual([]);
    expect(m.demandHints).toEqual([]);
    expect(m.plannerHints).toEqual([]);
    expect(m.prioritisation.areasWithNoEvidence).toEqual([...ALL_AREAS]);
  });

  test("groups conclusive and unresolved findings, newest first, and never counts inconclusive as a result", () => {
    const m = buildLearnedReadModel([
      row({ experimentKey: "old", decidedAt: "2026-09-01T00:00:00Z", decisionId: "d0" }),
      row({ experimentKey: "new", decidedAt: "2026-10-22T00:00:00Z", decisionId: "d2", area: "search", surface: "layout.explore_cards" }),
      row({ experimentKey: "kc", kind: "keep_control", hypothesisOutcome: "refuted", decisionId: "d3", area: "product", surface: "copy.onboarding" }),
      row({ experimentKey: "nc", kind: "no_conclusion", conclusive: false, hypothesisOutcome: "inconclusive", decisionId: "d4", area: "referrals", surface: "referral.invite_copy" }),
    ]);
    expect(m.total).toBe(4);
    expect(m.adopt.map((r) => r.experimentKey)).toEqual(["new", "old"]);
    expect(m.keepControl.map((r) => r.experimentKey)).toEqual(["kc"]);
    expect(m.unresolved.map((r) => r.experimentKey)).toEqual(["nc"]);
    const by = Object.fromEntries(m.prioritisation.byArea.map((a) => [a.area, a]));
    expect(by.conversion).toEqual({ area: "conversion", conclusive: 1, unresolved: 0 });
    expect(by.referrals).toEqual({ area: "referrals", conclusive: 0, unresolved: 1 });
    expect(m.prioritisation.areasWithNoEvidence).toEqual(["learning", "distribution", "partnerships"]);
  });

  test("planner hints carry only conclusive findings; demand hints carry the hypothesis signal for linked demand objects", () => {
    const m = buildLearnedReadModel([
      row({ experimentKey: "a", demandObjectId: "11111111-1111-4111-8111-111111111111", decisionId: "d1" }),
      row({ experimentKey: "b", kind: "keep_control", hypothesisOutcome: "refuted", area: "distribution", surface: "distribution.post_copy", decisionId: "d2" }),
      row({ experimentKey: "c", kind: "no_conclusion", conclusive: false, hypothesisOutcome: "inconclusive", demandObjectId: "22222222-2222-4222-8222-222222222222", decisionId: "d3" }),
      row({ experimentKey: "d", kind: "guardrail_stop", conclusive: false, hypothesisOutcome: "inconclusive", area: null, decisionId: "d4" }),
    ]);
    expect(m.plannerHints.map((h) => `${h.experimentKey}:${h.area}`)).toEqual(["a:conversion", "b:distribution"]);
    expect(m.plannerHints[0]!.guidance).toMatch(/Reuse the winning treatment/);
    expect(m.plannerHints[1]!.guidance).toMatch(/Do not repeat/);
    expect(m.demandHints.map((h) => `${h.experimentKey}:${h.signal}`)).toEqual(["a:supported", "c:inconclusive"]);
    expect(m.unresolved.map((r) => r.experimentKey).sort()).toEqual(["c", "d"]);
  });
});
