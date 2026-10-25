/**
 * Improvement tracking for interview practice. Scores here are COVERAGE of what a strong answer includes (see interview-eval.ts),
 * stored per competency. They are advice about practice, never skill evidence: nothing in this file or its callers writes to the
 * learner evidence ledger, and a trend never changes a skill level.
 */
export interface ScorePoint {
  competency: string;
  label: string;
  /** ISO timestamp the answer was evaluated. */
  at: string;
  /** Deterministic coverage, 0 to 1. */
  score: number;
}

export type TrendDirection = "improving" | "steady" | "declining" | "not-enough-data";

export interface CompetencyTrend {
  competency: string;
  label: string;
  points: number;
  /** Mean of the most recent answers (up to three), or null with no data. */
  latest: number | null;
  /** Recent mean minus the mean of the answers before it; null until there are two answers. */
  delta: number | null;
  direction: TrendDirection;
  /** True when recent coverage is below WEAK_BELOW. */
  weak: boolean;
}

export interface InterviewState {
  /** Completed practice sessions. */
  sessions: number;
  lastPracticedOn: string | null;
  byCompetency: CompetencyTrend[];
}

export const WEAK_BELOW = 0.5;
export const TREND_STEP = 0.08;
const RECENT = 3;

const mean = (xs: number[]) => xs.reduce((n, x) => n + x, 0) / xs.length;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Per-competency trend. With fewer than two answers the direction is "not-enough-data": unknown is not "steady". */
export function competencyTrends(points: ScorePoint[]): CompetencyTrend[] {
  const groups = new Map<string, ScorePoint[]>();
  for (const p of points) {
    if (!Number.isFinite(p.score) || p.score < 0 || p.score > 1 || !Number.isFinite(Date.parse(p.at))) continue;
    const list = groups.get(p.competency) ?? [];
    list.push(p);
    groups.set(p.competency, list);
  }
  const out: CompetencyTrend[] = [];
  for (const [competency, list] of groups) {
    const ordered = [...list].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const n = ordered.length;
    const recent = ordered.slice(-Math.min(RECENT, Math.ceil(n / 2)));
    const earlier = ordered.slice(Math.max(0, n - recent.length - RECENT), n - recent.length);
    const latest = mean(recent.map((p) => p.score));
    const delta = earlier.length ? latest - mean(earlier.map((p) => p.score)) : null;
    const direction: TrendDirection = delta === null ? "not-enough-data" : delta >= TREND_STEP ? "improving" : delta <= -TREND_STEP ? "declining" : "steady";
    out.push({ competency, label: ordered[n - 1]!.label, points: n, latest: r3(latest), delta: delta === null ? null : r3(delta), direction, weak: latest < WEAK_BELOW });
  }
  return out.sort((a, b) => Number(b.weak) - Number(a.weak) || (a.latest ?? 0) - (b.latest ?? 0) || a.competency.localeCompare(b.competency));
}

export function interviewState(completed: Array<{ completedAt: string }>, points: ScorePoint[]): InterviewState {
  const last = completed.map((s) => s.completedAt).filter((x) => Number.isFinite(Date.parse(x))).sort().pop();
  return { sessions: completed.length, lastPracticedOn: last ? last.slice(0, 10) : null, byCompetency: competencyTrends(points) };
}

export const emptyInterviewState = (): InterviewState => ({ sessions: 0, lastPracticedOn: null, byCompetency: [] });
