import { expect, test } from "@playwright/test";
import { METRIC_WEIGHTS, scoreDemandObject, type ScoredObservation } from "../../src/domain/growth/score";

const obs = (id: string, metric: ScoredObservation["metric"], value: number, observedOn: string, source = "internal.search_terms"): ScoredObservation => ({
  id, metric, value, observedOn, source, distinctUsers: 10,
});

test.describe("growth: explainable demand score", () => {
  const asOf = "2026-03-10";
  const observations = [
    obs("o1", "searches", 30, "2026-03-09"),
    obs("o2", "zero_results", 12, "2026-03-09"),
    obs("o3", "saves", 6, "2026-03-01", "internal.user_state"),
  ];

  test("every term cites observations, and the total is exactly the sum of the terms", () => {
    const b = scoreDemandObject(observations, asOf)!;
    expect(b.terms.length).toBeGreaterThan(0);
    for (const t of b.terms) {
      expect(t.observation_ids.length).toBeGreaterThan(0);
      expect(t.formula.length).toBeGreaterThan(0);
    }
    const sum = Math.round(b.terms.reduce((a, t) => a + t.points, 0) * 1000) / 1000;
    expect(b.total).toBe(sum);
  });

  test("terms only cite observations that were passed in", () => {
    const b = scoreDemandObject(observations, asOf)!;
    const known = new Set(observations.map((o) => o.id));
    for (const t of b.terms) for (const id of t.observation_ids) expect(known.has(id)).toBe(true);
  });

  test("volume terms follow the documented formula", () => {
    const b = scoreDemandObject([obs("o1", "searches", 7, asOf)], asOf)!;
    const t = b.terms.find((x) => x.name === "volume:searches")!;
    expect(t.points).toBe(Math.round(METRIC_WEIGHTS.searches * Math.log2(8) * 1000) / 1000);
    expect(t.points).toBe(3);
  });

  test("unmet demand outweighs passive views at equal volume", () => {
    const zero = scoreDemandObject([obs("a", "zero_results", 50, asOf)], asOf)!.total;
    const views = scoreDemandObject([obs("a", "views", 50, asOf)], asOf)!.total;
    expect(zero).toBeGreaterThan(views);
  });

  test("freshness decays: the same evidence scores lower when older", () => {
    const fresh = scoreDemandObject([obs("a", "searches", 20, "2026-03-10")], asOf)!.total;
    const old = scoreDemandObject([obs("a", "searches", 20, "2026-02-01")], asOf)!.total;
    expect(fresh).toBeGreaterThan(old);
  });

  test("breadth rewards independent sources, capped", () => {
    const one = scoreDemandObject([obs("a", "searches", 5, asOf, "s1")], asOf)!;
    const many = scoreDemandObject([obs("a", "searches", 5, asOf, "s1"), obs("b", "views", 5, asOf, "s2"), obs("c", "saves", 5, asOf, "s3"), obs("d", "other", 5, asOf, "s4")], asOf)!;
    expect(one.terms.find((t) => t.name === "breadth")!.points).toBe(0.5);
    expect(many.terms.find((t) => t.name === "breadth")!.points).toBe(1.5);
  });

  test("no observations means unknown (null), never zero", () => {
    expect(scoreDemandObject([], asOf)).toBeNull();
  });

  test("observations outside the window or in the future are excluded and reported", () => {
    const b = scoreDemandObject([obs("in", "searches", 5, asOf), obs("old", "searches", 500, "2025-01-01"), obs("future", "searches", 500, "2026-04-01")], asOf)!;
    expect(b.excluded.map((e) => e.observationId).sort()).toEqual(["future", "old"]);
    expect(b.terms.flatMap((t) => t.observation_ids)).not.toContain("old");
    expect(scoreDemandObject([obs("old", "searches", 5, "2025-01-01")], asOf)).toBeNull();
  });

  test("deterministic and order independent", () => {
    const a = scoreDemandObject(observations, asOf);
    const b = scoreDemandObject([...observations].reverse(), asOf);
    expect(a).toEqual(b);
  });

  test("a huge number cannot swamp the score (volume is capped)", () => {
    const big = scoreDemandObject([obs("a", "searches", 1e12, asOf)], asOf)!.terms.find((t) => t.name === "volume:searches")!.points;
    expect(big).toBe(METRIC_WEIGHTS.searches * 8);
  });
});
