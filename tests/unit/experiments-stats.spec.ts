import { expect, test } from "@playwright/test";
import { alphaForLook, chiSquareSf, normalCdf, normalQuantile, normalSf, obrienFlemingSpent, sampleRatioMismatch, twoProportionTest, wilsonInterval } from "../../src/domain/experiments/stats";

// Reference values are textbook constants or hand-computed from the formulas in the source comments.
test.describe("experiments: statistics against hand-computed values", () => {
  test("normal CDF, tail and quantile against table values", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 12);
    expect(normalCdf(1.96)).toBeCloseTo(0.9750021048517795, 12);
    expect(normalCdf(-3)).toBeCloseTo(0.0013498980316301, 12);
    expect(normalCdf(1)).toBeCloseTo(0.8413447460685429, 12);
    expect(normalSf(5)).toBeCloseTo(2.866515718791939e-7, 14);
    expect(normalCdf(40)).toBe(1);
    expect(normalCdf(-40)).toBe(0);
    expect(Number.isNaN(normalCdf(Number.NaN))).toBe(true);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 9);
    expect(normalQuantile(0.995)).toBeCloseTo(2.5758293035489, 9);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.959963984540054, 9);
    expect(() => normalQuantile(0)).toThrow(RangeError);
    expect(() => normalQuantile(1)).toThrow(RangeError);
  });

  test("chi-square tail: df=2 is exp(-x/2) exactly; df=1 matches the 5% critical value", () => {
    expect(chiSquareSf(25, 2)).toBeCloseTo(Math.exp(-12.5), 15);
    expect(chiSquareSf(3.841458820694124, 1)).toBeCloseTo(0.05, 10);
    expect(chiSquareSf(18.307038053275146, 10)).toBeCloseTo(0.05, 8);
    expect(chiSquareSf(0, 4)).toBe(1);
    expect(chiSquareSf(10.8275662, 1)).toBeCloseTo(0.001, 7);
  });

  test("two-proportion z with continuity correction: 100/1000 vs 130/1000", () => {
    // p1=.10 p2=.13 pooled=.115 se=sqrt(.115*.885*.002)=.0142672 cc=.5*(2/1000)=.001 z=(.03-.001)/.0142672=2.03265
    const r = twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 130 });
    expect(r.p1).toBe(0.1);
    expect(r.p2).toBe(0.13);
    expect(r.diff).toBeCloseTo(0.03, 12);
    expect(r.z).toBeCloseTo(2.032649, 5);
    expect(r.pValue).toBeCloseTo(0.042088, 5);
    // unpooled se=sqrt(.1*.9/1000+.13*.87/1000)=.0142514; half=1.959964*.0142514+.001=.0289330
    expect(r.ci.low).toBeCloseTo(0.001068, 5);
    expect(r.ci.high).toBeCloseTo(0.058932, 5);
    expect(r.ci.level).toBeCloseTo(0.95, 12);
    expect(r.relativeLift).toBeCloseTo(0.3, 12);
  });

  test("two-proportion z: 50/100 vs 65/100 (z=2.00256, p=0.045225)", () => {
    const r = twoProportionTest({ n: 100, x: 50 }, { n: 100, x: 65 });
    expect(r.z).toBeCloseTo(2.002556, 5);
    expect(r.pValue).toBeCloseTo(0.045225, 5);
    expect(r.ci.low).toBeCloseTo(0.004564, 5);
    expect(r.ci.high).toBeCloseTo(0.295436, 5);
  });

  test("the continuity correction makes the test more conservative than the uncorrected z", () => {
    const uncorrected = 0.03 / Math.sqrt(0.115 * 0.885 * 0.002);
    const r = twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 130 });
    expect(uncorrected).toBeCloseTo(2.1027, 3);
    expect(r.z).toBeLessThan(uncorrected);
  });

  test("symmetry, sign, alpha, and degenerate cases", () => {
    const up = twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 130 });
    const down = twoProportionTest({ n: 1000, x: 130 }, { n: 1000, x: 100 });
    expect(down.z).toBeCloseTo(-up.z, 12);
    expect(down.pValue).toBeCloseTo(up.pValue, 12);
    expect(down.diff).toBeCloseTo(-up.diff, 12);
    const same = twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 100 });
    expect(same.z).toBe(0);
    expect(same.pValue).toBe(1);
    const strict = twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 90 }, { alpha: 0.01 });
    expect(strict.ci.level).toBeCloseTo(0.99, 12);
    expect(strict.z).toBeCloseTo(-0.686343, 5);
    expect(strict.ci.high - strict.ci.low).toBeGreaterThan(twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 90 }).ci.high - twoProportionTest({ n: 1000, x: 100 }, { n: 1000, x: 90 }).ci.low);
    // a gap smaller than the continuity correction is not evidence
    const tiny = twoProportionTest({ n: 10, x: 0 }, { n: 10, x: 1 });
    expect(tiny.z).toBe(0);
    expect(tiny.pValue).toBe(1);
    expect(tiny.relativeLift).toBeNull(); // control rate 0: lift is unknown, not Infinity
    const allZero = twoProportionTest({ n: 50, x: 0 }, { n: 50, x: 0 });
    expect(allZero.pValue).toBe(1);
    expect(Number.isFinite(allZero.ci.low)).toBe(true);
  });

  test("invalid counts are refused", () => {
    expect(() => twoProportionTest({ n: 0, x: 0 }, { n: 10, x: 1 })).toThrow(RangeError);
    expect(() => twoProportionTest({ n: 10, x: 11 }, { n: 10, x: 1 })).toThrow(RangeError);
    expect(() => twoProportionTest({ n: 10, x: -1 }, { n: 10, x: 1 })).toThrow(RangeError);
    expect(() => twoProportionTest({ n: 10.5, x: 1 }, { n: 10, x: 1 })).toThrow(RangeError);
    expect(() => twoProportionTest({ n: 10, x: 1 }, { n: 10, x: 1 }, { alpha: 0 })).toThrow(RangeError);
    expect(() => twoProportionTest({ n: 10, x: 1 }, { n: 10, x: 1 }, { alpha: 1 })).toThrow(RangeError);
  });

  test("Wilson interval: 5/10 and 0/20", () => {
    const w = wilsonInterval(5, 10);
    expect(w.low).toBeCloseTo(0.236593, 5);
    expect(w.high).toBeCloseTo(0.763407, 5);
    const z = wilsonInterval(0, 20);
    expect(z.low).toBe(0);
    expect(z.high).toBeCloseTo(0.161125, 5);
    expect(() => wilsonInterval(1, 0)).toThrow(RangeError);
  });
});

test.describe("experiments: sample ratio mismatch", () => {
  test("a healthy 50/50 split is not flagged; the numbers are hand-checkable", () => {
    // expected 5150 each; chi = 2 * 150^2 / 5150 = 8.73786; df 1; p = 0.003117; not below the strict 0.001 threshold
    const r = sampleRatioMismatch([5000, 5300], [1, 1]);
    expect(r.expected).toEqual([5150, 5150]);
    expect(r.chiSquare).toBeCloseTo(8.737864, 5);
    expect(r.df).toBe(1);
    expect(r.pValue).toBeCloseTo(0.003117, 5);
    expect(r.mismatch).toBe(false);
  });

  test("a broken split is flagged", () => {
    const r = sampleRatioMismatch([5000, 5600], [1, 1]);
    expect(r.chiSquare).toBeCloseTo(33.962264, 5);
    expect(r.pValue).toBeLessThan(1e-6);
    expect(r.mismatch).toBe(true);
    expect(sampleRatioMismatch([1000, 1200], [1, 1]).mismatch).toBe(true);
  });

  test("three arms with unequal weights: 3400/2000/1000 against 3:2:1 gives chi-square 25 and p = exp(-12.5)", () => {
    const r = sampleRatioMismatch([3400, 2000, 1000], [3, 2, 1]);
    expect(r.chiSquare).toBeCloseTo(25, 9);
    expect(r.df).toBe(2);
    expect(r.pValue).toBeCloseTo(Math.exp(-12.5), 14);
    expect(r.mismatch).toBe(true);
    expect(sampleRatioMismatch([3200, 2133, 1067], [3, 2, 1]).mismatch).toBe(false);
  });

  test("the alpha is configurable, zero traffic is not a mismatch, bad input is refused", () => {
    expect(sampleRatioMismatch([5000, 5300], [1, 1], { alpha: 0.01 }).mismatch).toBe(true);
    expect(sampleRatioMismatch([0, 0], [1, 1]).mismatch).toBe(false);
    expect(() => sampleRatioMismatch([1], [1])).toThrow(RangeError);
    expect(() => sampleRatioMismatch([1, 2], [1])).toThrow(RangeError);
    expect(() => sampleRatioMismatch([1, -2], [1, 1])).toThrow(RangeError);
    expect(() => sampleRatioMismatch([1, 2], [1, 0])).toThrow(RangeError);
  });
});

test.describe("experiments: O'Brien-Fleming alpha spending", () => {
  test("spends almost nothing early and everything at the end", () => {
    expect(obrienFlemingSpent(1, 0.05)).toBeCloseTo(0.05, 12);
    expect(obrienFlemingSpent(0.5, 0.05)).toBeCloseTo(0.0055746, 6); // 2 - 2*Phi(1.959964/sqrt(.5))
    expect(obrienFlemingSpent(0.25, 0.05)).toBeCloseTo(0.0000886, 7);
    expect(obrienFlemingSpent(0.1, 0.05)).toBeLessThan(1e-8);
    expect(obrienFlemingSpent(0, 0.05)).toBe(0);
    expect(obrienFlemingSpent(5, 0.05)).toBeCloseTo(0.05, 12); // capped at t = 1
  });

  test("monotone, and the per-look increments sum to the total", () => {
    const ts = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1];
    let prev = 0;
    let sum = 0;
    for (const t of ts) {
      const inc = alphaForLook(t, prev, 0.05);
      expect(inc).toBeGreaterThanOrEqual(0);
      sum += inc;
      prev = t;
    }
    expect(sum).toBeCloseTo(0.05, 12);
    expect(alphaForLook(0.5, 0, 0.05)).toBeCloseTo(0.0055746, 6);
    expect(alphaForLook(1, 0.5, 0.05)).toBeCloseTo(0.0444254, 6);
    expect(alphaForLook(0.3, 0.6, 0.05)).toBe(0); // never negative
  });
});
