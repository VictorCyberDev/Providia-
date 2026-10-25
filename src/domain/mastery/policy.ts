import type { CheckResult, Rubric } from "./rubric";

/**
 * The acceptance policy: a deterministic function from stored signals to an outcome. AI never decides; an AI
 * evaluator contributes only a PROPOSED score vector that this policy weighs. Evidence is written only from an
 * `accepted` decision, and the authority recorded is the one that actually vouched:
 *
 *   reviewer  a human reviewer (not the learner) approved, the hard checks passed, and the reviewer's own scores meet
 *             every judged threshold.
 *   rubric    hard checks all passed AND every judged criterion's proposed score is at or above its minimum AND their
 *             weighted mean meets the rubric threshold AND a second independent signal exists: an `independent`
 *             deterministic check (all of them passed) verifying a property of the artifact itself.
 *
 * Anything short of that is never accepted: failed hard checks -> needs_revision; AI-only without an independent
 * signal -> pending_review (a human decides); AI scores below threshold -> needs_revision (the learner may ask for a
 * human review); reviewer reject -> rejected.
 */

export type Outcome = "accepted" | "needs_revision" | "pending_review" | "rejected";
export type Authority = "rubric" | "reviewer";

export interface Judgement {
  source: "ai" | "reviewer";
  /** criterion id -> score in [0,1]. Untrusted: clamped and filtered by `sanitizeScores`. */
  scores: Record<string, number>;
}
export interface ReviewerVerdict { reviewerId: string; decision: "approve" | "revise" | "reject"; scores: Record<string, number> }

export interface PolicyInput {
  rubric: Rubric;
  submitterId: string;
  checks: CheckResult[];
  /** AI proposal, if one was obtained and validated. Absent when the evaluator is off or returned unusable output. */
  aiProposal?: Record<string, number> | null;
  reviewer?: ReviewerVerdict | null;
  /** The learner asked for a human to look after an automated evaluation fell short. Never raises a score; only routes to a person. */
  reviewRequested?: boolean;
}

export interface PolicyDecision {
  outcome: Outcome;
  authority: Authority | null;
  /** 0..1, shown to the learner and stored as evidence score. Not a probability of anything. */
  score: number;
  reasons: string[];
  hardPassed: boolean;
  independentPassed: boolean;
}

/** Keep only known criteria, finite numbers, clamped to [0,1]. */
export function sanitizeScores(rubric: Rubric, raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const j of rubric.judged) {
    if (!Object.prototype.hasOwnProperty.call(raw, j.id)) continue;
    const n = (raw as Record<string, unknown>)[j.id];
    if (typeof n === "number" && Number.isFinite(n)) out[j.id] = Math.min(1, Math.max(0, n));
  }
  return out;
}

function checkScore(checks: CheckResult[]): number {
  const w = checks.reduce((s, c) => s + c.weight, 0);
  return w > 0 ? checks.reduce((s, c) => s + (c.passed ? c.weight : 0), 0) / w : 0;
}

function judgedMean(rubric: Rubric, scores: Record<string, number>): number {
  const w = rubric.judged.reduce((s, j) => s + j.weight, 0);
  return w > 0 ? rubric.judged.reduce((s, j) => s + (scores[j.id] ?? 0) * j.weight, 0) / w : 0;
}

function judgedProblems(rubric: Rubric, scores: Record<string, number>): string[] {
  const out: string[] = [];
  for (const j of rubric.judged) {
    const s = scores[j.id];
    if (s === undefined) out.push(`"${j.label}" was not scored`);
    else if (s + 1e-12 < j.minScore) out.push(`"${j.label}" scored ${s.toFixed(2)}, below the minimum ${j.minScore}`);
  }
  if (rubric.judged.length && judgedMean(rubric, scores) + 1e-12 < rubric.judgedMean) out.push(`overall judged score ${judgedMean(rubric, scores).toFixed(2)} is below ${rubric.judgedMean}`);
  return out;
}

export function decide(input: PolicyInput): PolicyDecision {
  const { rubric, checks } = input;
  const hard = checks.filter((c) => c.required);
  const failedHard = hard.filter((c) => !c.passed);
  const hardPassed = hard.every((c) => c.passed) && hard.length > 0;
  const independent = checks.filter((c) => c.independent);
  const independentPassed = independent.length > 0 && independent.every((c) => c.passed);
  const reviewer = input.reviewer ?? null;
  const reviewerScores = reviewer ? sanitizeScores(rubric, reviewer.scores) : {};
  const ai = input.aiProposal ? sanitizeScores(rubric, input.aiProposal) : null;
  const shown = rubric.judged.length ? 0.5 * checkScore(checks) + 0.5 * judgedMean(rubric, reviewer ? reviewerScores : (ai ?? {})) : checkScore(checks);
  const base = { score: Math.round(shown * 1000) / 1000, hardPassed, independentPassed };

  // A reviewer who is the submitter has no standing; the verdict is ignored, not trusted.
  const effective = reviewer && reviewer.reviewerId !== input.submitterId ? reviewer : null;
  const reasons: string[] = [];
  if (reviewer && !effective) reasons.push("a learner cannot review their own work; that verdict was ignored");

  if (failedHard.length || !hardPassed) {
    if (!hard.length) reasons.push("the rubric has no required checks, so nothing can be accepted");
    reasons.push(...failedHard.map((c) => `required check failed: ${c.label} (${c.detail})`));
    if (effective?.decision === "reject") return { ...base, outcome: "rejected", authority: null, reasons: [...reasons, "a reviewer rejected this submission"] };
    return { ...base, outcome: "needs_revision", authority: null, reasons };
  }

  if (effective) {
    if (effective.decision === "reject") return { ...base, outcome: "rejected", authority: null, reasons: [...reasons, "a reviewer rejected this submission"] };
    if (effective.decision === "revise") return { ...base, outcome: "needs_revision", authority: null, reasons: [...reasons, "a reviewer asked for a revision"] };
    const problems = judgedProblems(rubric, reviewerScores);
    if (problems.length) return { ...base, outcome: "needs_revision", authority: null, reasons: [...reasons, "reviewer approval cannot override the rubric:", ...problems] };
    return { ...base, outcome: "accepted", authority: "reviewer", reasons: [...reasons, "approved by a human reviewer against the rubric"] };
  }

  if (rubric.judged.length) {
    if (!ai || Object.keys(ai).length === 0) return { ...base, outcome: "pending_review", authority: null, reasons: [...reasons, "no usable evaluator proposal; a human reviewer must judge this"] };
    const problems = judgedProblems(rubric, ai);
    if (problems.length) {
      if (input.reviewRequested) return { ...base, outcome: "pending_review", authority: null, reasons: [...reasons, "the learner asked for a human review of an evaluation that fell short:", ...problems] };
      return { ...base, outcome: "needs_revision", authority: null, reasons: [...reasons, "proposed evaluation is below the rubric thresholds:", ...problems] };
    }
  }
  if (!independentPassed) {
    return {
      ...base,
      outcome: "pending_review",
      authority: null,
      reasons: [...reasons, independent.length ? "an independent artifact check did not pass; a human reviewer must decide" : "this rubric has no independent artifact check, so only a human reviewer can accept it"],
    };
  }
  return { ...base, outcome: "accepted", authority: "rubric", reasons: [...reasons, "hard checks passed, judged criteria met the thresholds, and an independent artifact check passed"] };
}

/** What acceptance does and does not establish. Shown wherever a result is shown. */
export const NOT_PROVEN = [
  "That you did the work unaided: submissions are not proctored.",
  "That you can do it again, on other inputs, under time pressure, or in a real job.",
  "Anything about an employer's or school's own standard; this is Providia's rubric, not an external credential.",
] as const;
