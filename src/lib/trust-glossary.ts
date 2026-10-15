import type { EligibilityState, FitBand, PriorityBand } from "@/lib/intel/types";

/**
 * Trust glossary: the one place the public and in-app trust words are defined. UI code and the /methodology page read
 * from here, so a word cannot mean one thing on a listing and another in the app.
 *
 * Rules the words follow:
 *  - "Checked" is about WHEN we last looked at a listing's official page. It is not verification and not a guarantee.
 *  - "Verified" is not shown to the public. It is reserved for strict per-field provenance verification
 *    (isProvidiaVerified in src/lib/intel/verification.ts), which is not used on any public surface.
 *  - Eligibility has exactly four states. "Needs review" belongs to eligibility only.
 *  - The private ordering of a student's picks (priority) uses its own words, so no phrase names two concepts.
 *  - Fit is a qualitative label, never a number, and never a probability of winning.
 */

/** A listing checked within this many days is described by how long ago; older ones say "over 21 days ago". */
export const RECENT_DAYS = 21;

/** The check-date wording on listings (recency.ts builds the phrase from these). */
export const CHECK_LABEL = {
  today: "Checked today",
  oneDay: "Checked 1 day ago",
  days: (n: number) => `Checked ${n} days ago`,
  stale: `Checked over ${RECENT_DAYS} days ago`,
  unknown: "Check date not recorded",
  lastChecked: "Last checked",
} as const;

/** The three listing-level labels students meet, with what each one means. */
export const TRUST_TERMS = {
  checkedRecently: {
    label: "Checked recently",
    meaning: `We checked the official page in the last ${RECENT_DAYS} days. Every listing shows how long ago.`,
  },
  checkedStale: {
    label: CHECK_LABEL.stale,
    meaning: "It may have changed since. Check the official page yourself.",
  },
  warning: {
    label: "Warning",
    meaning: "Asks for fees or bank details, guarantees a win, or can’t be found anywhere reputable. Warning listings are left out of the lists.",
  },
} as const;

/** The word "Verified" is intentionally absent from public pages. */
export const VERIFIED_NOTE = "We don’t use the word “Verified” on listings. A check date tells you when we looked, not that every detail is confirmed.";

/** Eligibility states, in display order. Shown to signed-in students against their own profile. */
export const ELIGIBILITY_ORDER: EligibilityState[] = ["eligible", "not-eligible", "cannot-tell", "likely"];
export const ELIGIBILITY_STATES: Record<EligibilityState, { label: string; meaning: string }> = {
  eligible: {
    label: "Eligible on confirmed checks",
    meaning: "Your profile meets every rule we can check, and the listing’s eligibility details were confirmed against the official page recently.",
  },
  "not-eligible": {
    label: "Not eligible on confirmed checks",
    meaning: "Your profile doesn’t meet a rule we can check, and the listing’s eligibility details were confirmed against the official page recently.",
  },
  "cannot-tell": {
    label: "Need more information",
    meaning: "We can’t tell yet because your profile is missing something the listing asks about, such as your country, level or CGPA. Add it and the state updates.",
  },
  likely: {
    label: "Needs review",
    meaning: "Don’t rely on a yes or a no yet. The listing has conditions we can’t check automatically, or its eligibility details haven’t been confirmed recently. Read the official page.",
  },
};
export const ELIGIBILITY_LABEL: Record<EligibilityState, string> = {
  eligible: ELIGIBILITY_STATES.eligible.label,
  "not-eligible": ELIGIBILITY_STATES["not-eligible"].label,
  "cannot-tell": ELIGIBILITY_STATES["cannot-tell"].label,
  likely: ELIGIBILITY_STATES.likely.label,
};

/**
 * The private ordering of a student's own picks. These words are deliberately different from the eligibility words:
 * "Needs review" and "Need more information" belong to eligibility only.
 */
export const PRIORITY_LABEL: Record<PriorityBand, string> = {
  "focus-first": "Focus first",
  "worth-reviewing": "Worth reviewing",
  "needs-review": "Check details first",
  "need-more-information": "Add your details first",
};

/** Qualitative fit, from the student’s own preferences. Never a number or a chance of winning. */
export const FIT_LABEL: Record<FitBand, string> = {
  strong: "Strong fit",
  good: "Good fit",
  mixed: "Mixed fit",
  limited: "Limited fit",
  unknown: "Fit needs more info",
};
/** Shown instead of a fit label when the eligibility state is "Not eligible on confirmed checks". */
export const NOT_ELIGIBLE_SHORT = "Not eligible";
