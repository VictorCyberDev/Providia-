/**
 * Explainable demand priority. Every term of the score is traceable to the observations that produced it:
 * score = sum(term.points), each term lists observation_ids, and the database refuses a score whose terms do not sum to it
 * or that cites an observation belonging to another demand object. No model is involved; same inputs, same score.
 */

export type ObservationMetric =
  | "searches" | "zero_results" | "views" | "saves" | "applications" | "conversions" | "referrals" | "content_gap" | "external_mention" | "other";

export interface ScoredObservation {
  id: string;
  metric: ObservationMetric;
  value: number;
  distinctUsers: number | null;
  /** ISO date (YYYY-MM-DD). */
  observedOn: string;
  source: string;
}

export interface ScoreTerm {
  name: string;
  points: number;
  observation_ids: string[];
  formula: string;
}

export interface ScoreBreakdown {
  version: 1;
  asOf: string;
  windowDays: number;
  terms: ScoreTerm[];
  total: number;
  excluded: { observationId: string; reason: "outside_window" | "future" }[];
}

export const SCORE_VERSION = 1;
export const DEFAULT_WINDOW_DAYS = 90;

/**
 * Weight per metric: how strongly one unit of log-volume of this evidence says "act on this demand".
 * Unmet demand (zero results, content gaps) and committed actions (saves, applications, conversions) outweigh passive views.
 */
export const METRIC_WEIGHTS: Record<ObservationMetric, number> = {
  conversions: 5, applications: 4, saves: 3, zero_results: 3, content_gap: 3, referrals: 2, searches: 1, external_mention: 1, other: 0.5, views: 0.25,
};
const VOLUME_CAP = 8; // log2 cap, so one huge number cannot swamp every other term
const FRESHNESS_MAX = 2;
const FRESHNESS_HALF_LIFE_DAYS = 14;
const BREADTH_PER_SOURCE = 0.5;
const BREADTH_MAX_SOURCES = 3;

const round3 = (n: number) => Math.round(n * 1000) / 1000;

function dayNumber(iso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return NaN;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

/** Returns null when there is nothing to score: a demand object with no observations has an unknown priority, not zero. */
export function scoreDemandObject(observations: readonly ScoredObservation[], asOfIso: string, windowDays = DEFAULT_WINDOW_DAYS): ScoreBreakdown | null {
  const asOf = dayNumber(asOfIso);
  if (!Number.isFinite(asOf)) throw new Error("scoreDemandObject: asOf must be YYYY-MM-DD");
  const excluded: ScoreBreakdown["excluded"] = [];
  const live: Array<ScoredObservation & { age: number }> = [];
  for (const o of observations) {
    const day = dayNumber(o.observedOn);
    if (!Number.isFinite(day) || !Number.isFinite(o.value) || o.value < 0) continue;
    if (day > asOf) excluded.push({ observationId: o.id, reason: "future" });
    else if (asOf - day > windowDays) excluded.push({ observationId: o.id, reason: "outside_window" });
    else live.push({ ...o, age: asOf - day });
  }
  if (live.length === 0) return null;

  const terms: ScoreTerm[] = [];
  const byMetric = new Map<ObservationMetric, typeof live>();
  for (const o of live) byMetric.set(o.metric, [...(byMetric.get(o.metric) ?? []), o]);
  for (const metric of [...byMetric.keys()].sort()) {
    const group = byMetric.get(metric)!;
    const sum = group.reduce((a, o) => a + o.value, 0);
    const volume = Math.min(Math.log2(1 + sum), VOLUME_CAP);
    const points = round3(METRIC_WEIGHTS[metric] * volume);
    terms.push({
      name: `volume:${metric}`,
      points,
      observation_ids: group.map((o) => o.id).sort(),
      formula: `${METRIC_WEIGHTS[metric]} * min(log2(1 + ${round3(sum)}), ${VOLUME_CAP})`,
    });
  }
  const newest = live.reduce((a, o) => (o.age < a.age ? o : a));
  const newestAll = live.filter((o) => o.age === newest.age);
  terms.push({
    name: "freshness",
    points: round3(FRESHNESS_MAX * Math.pow(0.5, newest.age / FRESHNESS_HALF_LIFE_DAYS)),
    observation_ids: newestAll.map((o) => o.id).sort(),
    formula: `${FRESHNESS_MAX} * 0.5^(${newest.age}d / ${FRESHNESS_HALF_LIFE_DAYS}d)`,
  });
  const perSource = new Map<string, string>();
  for (const o of [...live].sort((a, b) => a.id.localeCompare(b.id))) if (!perSource.has(o.source)) perSource.set(o.source, o.id);
  const sources = [...perSource.keys()].sort();
  const counted = Math.min(sources.length, BREADTH_MAX_SOURCES);
  terms.push({
    name: "breadth",
    points: round3(BREADTH_PER_SOURCE * counted),
    observation_ids: sources.map((s) => perSource.get(s)!),
    formula: `${BREADTH_PER_SOURCE} * min(${sources.length} distinct sources, ${BREADTH_MAX_SOURCES})`,
  });
  const total = round3(terms.reduce((a, t) => a + t.points, 0));
  // Sorted so the breakdown is the same for the same observations whatever order they were read in (terms are already ordered).
  excluded.sort((a, b) => a.observationId.localeCompare(b.observationId));
  return { version: SCORE_VERSION, asOf: asOfIso, windowDays, terms, total, excluded };
}
