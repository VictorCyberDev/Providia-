/**
 * Canonical weights for Providia Match. One place, documented, used by src/lib/intel/match.ts.
 *
 * Providia Match is a profile-alignment estimate, NOT a probability of being selected.
 *
 * How the score works:
 *  1. Eligibility rules (country, level, CGPA) decide whether you can apply at all. Any rule with evidence that you
 *     can't apply makes the result "Not eligible" (score 0). Missing information is "Can't tell", never a pass or fail.
 *  2. Each factor below that applies to the opportunity and is KNOWN contributes its weight × credit
 *     (match = 1, partial = 0.5, mismatch = 0). Unknown factors don't add or subtract; they lower `coverage`.
 *  3. score = round(100 × earned ÷ weight of known factors). `coverage` = known weight ÷ applicable weight, so the UI can
 *     say "based on 4 of 6 factors" and ask for what's missing. Below MIN_COVERAGE we show "Can't tell yet", not a number.
 *
 * Why these weights: whether you can apply (country, level) and whether the award is for your subject matter most;
 * CGPA only applies when the official page sets a minimum; goal, funding and destination reflect your own stated
 * preferences and count less than eligibility. They are a starting point to revisit once outcome data exists.
 */
export const MATCH_WEIGHTS = {
  country: 20,
  level: 20,
  field: 20,
  cgpa: 10,
  goal: 15,
  funding: 10,
  destination: 5,
} as const;
export type MatchFactorKey = keyof typeof MATCH_WEIGHTS;

export const CREDIT = { match: 1, partial: 0.5, mismatch: 0 } as const;

/** Below this share of known weight, the UI shows "Can't tell yet" instead of a percentage. */
export const MIN_COVERAGE = 0.5;

/** "Strong match" on the radar: eligible (or likely) and at least this score with enough coverage. */
export const STRONG_MATCH = 75;

/** A listing checked on its official source within this many days counts as fresh. */
export const FRESH_DAYS = 21;

/** Typical lead time referees need (used to bring reference requests forward). */
export const REFEREE_LEAD_DAYS = 7;

/**
 * Match confidence, from the share of applicable weight that is known (coverage) and the eligibility confidence:
 *  high   = coverage ≥ 0.85 and eligibility confidence is high (every core rule known);
 *  medium = coverage ≥ MIN_COVERAGE;
 *  low    = otherwise (the score is then null, "Can't tell yet").
 */
export const MATCH_CONFIDENCE = { high: 0.85 } as const;

/** Lifecycle "closing soon" window, in days. */
export const CLOSING_SOON_DAYS = 14;

/**
 * Usual lead time (days) for each kind of preparation. The next best action starts the slowest unfinished item first,
 * and marks it urgent when fewer days are left than its lead time. Referees need the longest (REFEREE_LEAD_DAYS);
 * a statement takes a few sittings; documents are usually on hand but may need requesting (transcripts).
 */
export const LEAD_DAYS = {
  recommendation: REFEREE_LEAD_DAYS,
  statement: 4,
  academic: 3,
  language: 3,
  document: 2,
  cv: 1,
} as const;
