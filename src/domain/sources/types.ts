/**
 * Canonical vocabulary of the source network (M12) and safe rechecking (M27).
 *
 * Providia distinguishes four things and never lets one stand in for another:
 *  - an OBSERVATION: what a snapshot of a source page said when it was fetched (observed facts, fingerprints)
 *  - EVIDENCE: an observation an editor reviewed and recorded through the M3 gate (opportunity_fact_evidence)
 *  - a CHANGE: a difference between two observations (or between an observation and what Providia currently states)
 *  - TRUTH: the canonical cycle facts and the strict-verification state. Only editorial decisions move these.
 * Automation in this module produces observations, changes, flags and health. It never verifies and never edits truth.
 */

/** Facts a recheck can read deterministically from a page. A subset of the M3 fact keys. */
export const OBSERVED_FACT_KEYS = ["deadline", "opens_on", "status", "application_url"] as const;
export type ObservedFactKey = (typeof OBSERVED_FACT_KEYS)[number];

export type NormalizedFact = {
  key: ObservedFactKey;
  /** deadline/opens_on: ISO date. status: "open" | "closed". application_url: normalized https URL. */
  value: string;
  /** sha256 of the canonical JSON of {key, value}. Equal fingerprint means the same fact. */
  fingerprint: string;
  evidence: { method: "keyword_date" | "phrase" | "link"; snippet: string };
};

export type FactSet = {
  facts: Partial<Record<ObservedFactKey, NormalizedFact>>;
  /** Facts the page stated more than one way. They are unknown for comparison, never guessed. */
  ambiguous: ObservedFactKey[];
};

/** Canonical fact values Providia currently states for the cycle (from opportunity_cycles). Unknown is null. */
export type CanonicalFacts = Partial<Record<ObservedFactKey, string | null>>;

/** Source health states. `restored` is transient (the first healthy check after an outage). */
export const HEALTH_STATES = ["healthy", "degraded", "unavailable", "restored", "redirected", "replaced", "expired"] as const;
export type HealthState = (typeof HEALTH_STATES)[number];

export type RedirectScope = "none" | "same_site_temporary" | "same_site_permanent" | "cross_site";

/** Source event ledger types (public.source_events). */
export const SOURCE_EVENT_TYPES = [
  "degraded",
  "source_unavailable",
  "source_restored",
  "redirected",
  "replaced",
  "expired",
  "material_change",
  "no_meaningful_change",
] as const;
export type SourceEventType = (typeof SOURCE_EVENT_TYPES)[number];

export type Materiality = "none" | "minor" | "material" | "critical";

/** Subset of public.opportunity_change_events.change_type that rechecks can raise. */
export type ChangeType = "deadline" | "opened" | "closed" | "application_url" | "other";

export type ChangeKind =
  | "deadline_changed"
  | "deadline_mismatch"
  | "opens_on_changed"
  | "opens_on_mismatch"
  | "closed"
  | "reopened"
  | "status_mismatch"
  | "application_url_changed"
  | "application_url_mismatch"
  | "application_url_removed"
  | "fact_unobserved";

export type DetectedChange = {
  kind: ChangeKind;
  factKey: ObservedFactKey;
  changeType: ChangeType;
  oldValue: string | null;
  newValue: string | null;
  materiality: Materiality;
  /** The only facts this change puts under review. Every other fact is left alone. */
  affectedFactKeys: ObservedFactKey[];
  /** Verified facts (strict verification basis) that this change contradicts: the M3 gate demotes only for these. */
  verificationImpact: ObservedFactKey[];
  reason: string;
};

export type ChangeAssessment = {
  changes: DetectedChange[];
  /** Union of affectedFactKeys over material and critical changes: the fact-level review set. */
  reviewFactKeys: ObservedFactKey[];
  /** True when something material or critical was found. A different page hash alone is not meaningful. */
  meaningful: boolean;
};

/** What a UI needs to say how much to trust a fact right now. */
export type FactVerificationState = "verified" | "reviewed_unverified" | "observed_only" | "unknown" | "needs_review" | "conflicting";
