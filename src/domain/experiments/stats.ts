/**
 * Pure statistics for experiment analysis (M28). No I/O, no randomness, no dependencies.
 * Everything here is verified in tests/unit/experiments-stats.spec.ts against hand-computed values.
 */

/** Standard normal CDF, Graeme West's double-precision algorithm (absolute error below 1e-14). */
export function normalCdf(x: number): number {
  if (Number.isNaN(x)) return Number.NaN;
  const xa = Math.abs(x);
  let tail: number;
  if (xa > 37) tail = 0;
  else {
    const e = Math.exp(-xa * xa / 2);
    if (xa < 7.07106781186547) {
      let b = 3.52624965998911e-2 * xa + 0.700383064443688;
      b = b * xa + 6.37396220353165;
      b = b * xa + 33.912866078383;
      b = b * xa + 112.079291497871;
      b = b * xa + 221.213596169931;
      b = b * xa + 220.206867912376;
      const c = e * b;
      b = 8.83883476483184e-2 * xa + 1.75566716318264;
      b = b * xa + 16.064177579207;
      b = b * xa + 86.7807322029461;
      b = b * xa + 296.564248779674;
      b = b * xa + 637.333633378831;
      b = b * xa + 793.826512519948;
      b = b * xa + 440.413735824752;
      tail = c / b;
    } else {
      let b = xa + 0.65;
      b = xa + 4 / b;
      b = xa + 3 / b;
      b = xa + 2 / b;
      b = xa + 1 / b;
      tail = e / b / 2.506628274631;
    }
  }
  return x > 0 ? 1 - tail : tail;
}

/** Upper tail P(Z > x), accurate far into the tail. */
export const normalSf = (x: number): number => normalCdf(-x);

/** Inverse standard normal CDF by bisection on normalCdf (robust; accurate to about 1e-12). */
export function normalQuantile(p: number): number {
  if (!(p > 0 && p < 1)) throw new RangeError("normalQuantile: p must be in (0, 1)");
  let lo = -40;
  let hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (normalCdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Regularised upper incomplete gamma Q(a, x) (Numerical Recipes series / continued fraction). */
export function gammaQ(a: number, x: number): number {
  if (x < 0 || a <= 0) throw new RangeError("gammaQ: need a > 0 and x >= 0");
  if (x === 0) return 1;
  const lnGamma = (z: number): number => {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = z;
    let tmp = z + 5.5;
    tmp -= (z + 0.5) * Math.log(tmp);
    let ser = 1.000000000190015;
    for (const cj of c) ser += cj / ++y;
    return -tmp + Math.log((2.5066282746310005 * ser) / z);
  };
  if (x < a + 1) {
    let ap = a;
    let sum = 1 / a;
    let del = sum;
    for (let n = 0; n < 1000; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-16) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}

/** P(chi-square with `df` degrees of freedom >= x). */
export const chiSquareSf = (x: number, df: number): number => (x <= 0 ? 1 : gammaQ(df / 2, x / 2));

export interface Arm {
  /** Units exposed (the denominator). */
  n: number;
  /** Units that converted (the numerator). Never greater than n. */
  x: number;
}

export interface TwoProportionResult {
  p1: number;
  p2: number;
  /** p2 - p1 (treatment minus control). */
  diff: number;
  /** Continuity-corrected z; 0 when the corrected gap is not positive. Sign follows diff. */
  z: number;
  /** Two-sided p-value from the continuity-corrected z. */
  pValue: number;
  /** Continuity-corrected (Fleiss) interval for the difference at the stated confidence. */
  ci: { low: number; high: number; level: number };
  /** Relative lift (p2 - p1) / p1, null when the control rate is 0 (unknown, not infinite). */
  relativeLift: number | null;
}

function assertArm(a: Arm, name: string) {
  if (!Number.isInteger(a.n) || !Number.isInteger(a.x) || a.n <= 0 || a.x < 0 || a.x > a.n) {
    throw new RangeError(`${name}: need integer 0 <= x <= n and n > 0 (got x=${a.x}, n=${a.n})`);
  }
}

/**
 * Two-proportion z-test with Yates continuity correction, pooled variance for the test and unpooled variance for the interval.
 *   z = (|p2 - p1| - (1/2)(1/n1 + 1/n2)) / sqrt(p(1-p)(1/n1 + 1/n2)),  p = (x1+x2)/(n1+n2)
 *   CI = (p2 - p1) -/+ (z_{1-a/2} sqrt(p1 q1/n1 + p2 q2/n2) + (1/2)(1/n1 + 1/n2))
 */
export function twoProportionTest(control: Arm, treatment: Arm, opts: { alpha?: number } = {}): TwoProportionResult {
  assertArm(control, "control");
  assertArm(treatment, "treatment");
  const alpha = opts.alpha ?? 0.05;
  if (!(alpha > 0 && alpha < 1)) throw new RangeError("alpha must be in (0, 1)");
  const p1 = control.x / control.n;
  const p2 = treatment.x / treatment.n;
  const diff = p2 - p1;
  const pooled = (control.x + treatment.x) / (control.n + treatment.n);
  const invSum = 1 / control.n + 1 / treatment.n;
  const cc = 0.5 * invSum;
  const sePooled = Math.sqrt(pooled * (1 - pooled) * invSum);
  let z = 0;
  let pValue = 1;
  if (sePooled > 0) {
    const mag = Math.max(0, Math.abs(diff) - cc) / sePooled;
    z = diff < 0 ? -mag : mag;
    pValue = Math.min(1, 2 * normalSf(mag));
  }
  const seUnpooled = Math.sqrt((p1 * (1 - p1)) / control.n + (p2 * (1 - p2)) / treatment.n);
  const half = normalQuantile(1 - alpha / 2) * seUnpooled + cc;
  return {
    p1,
    p2,
    diff,
    z,
    pValue,
    ci: { low: diff - half, high: diff + half, level: 1 - alpha },
    relativeLift: p1 > 0 ? diff / p1 : null,
  };
}

export interface SrmResult {
  chiSquare: number;
  df: number;
  pValue: number;
  /** True when the observed split is implausible under the planned allocation. */
  mismatch: boolean;
  expected: number[];
  observed: number[];
}

/**
 * Sample-ratio-mismatch check: chi-square goodness of fit of observed exposure counts against the planned allocation weights.
 * The conventional strict threshold is p < 0.001, because an SRM means assignment or logging is broken and no result is trustworthy.
 */
export function sampleRatioMismatch(observed: readonly number[], weights: readonly number[], opts: { alpha?: number } = {}): SrmResult {
  if (observed.length !== weights.length || observed.length < 2) throw new RangeError("srm: need matching observed/weights with at least 2 arms");
  if (observed.some((o) => !Number.isFinite(o) || o < 0)) throw new RangeError("srm: observed counts must be non-negative");
  if (weights.some((w) => !(w > 0))) throw new RangeError("srm: weights must be positive");
  const total = observed.reduce((a, b) => a + b, 0);
  const wsum = weights.reduce((a, b) => a + b, 0);
  const expected = weights.map((w) => (total * w) / wsum);
  const df = observed.length - 1;
  if (total === 0) return { chiSquare: 0, df, pValue: 1, mismatch: false, expected, observed: [...observed] };
  const chi = observed.reduce((s, o, i) => s + (o - expected[i]!) ** 2 / expected[i]!, 0);
  const pValue = chiSquareSf(chi, df);
  return { chiSquare: chi, df, pValue, mismatch: pValue < (opts.alpha ?? 0.001), expected, observed: [...observed] };
}

/**
 * Lan-DeMets O'Brien-Fleming-type alpha-spending function: cumulative alpha spent at information fraction t in (0, 1].
 *   alpha*(t) = 2 - 2 * Phi(z_{1-alpha/2} / sqrt(t))
 * It is very small early and reaches `alpha` at t = 1, which is exactly the "no early wins on a lucky streak" behaviour.
 */
export function obrienFlemingSpent(t: number, alpha: number): number {
  if (!(t > 0)) return 0;
  const tt = Math.min(1, t);
  return Math.min(alpha, 2 - 2 * normalCdf(normalQuantile(1 - alpha / 2) / Math.sqrt(tt)));
}

/** Alpha available for THIS look: what the spending function allows now minus what earlier looks already spent. */
export function alphaForLook(t: number, previousT: number, alpha: number): number {
  return Math.max(0, obrienFlemingSpent(t, alpha) - obrienFlemingSpent(previousT, alpha));
}

/** Wilson score interval for one proportion (used for display of a single arm's rate). */
export function wilsonInterval(x: number, n: number, level = 0.95): { low: number; high: number } {
  if (!Number.isInteger(n) || n <= 0 || x < 0 || x > n) throw new RangeError("wilson: need 0 <= x <= n, n > 0");
  const z = normalQuantile(1 - (1 - level) / 2);
  const p = x / n;
  const d = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}
