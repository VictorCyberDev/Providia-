import type { Opportunity } from "@/data/types";

/** Where a piece of reasoning comes from. Shown to students so nothing is an unexplained AI verdict. */
export type Source = "your-profile" | "official-source" | "providia";

export type EligibilityState = "eligible" | "likely" | "not-eligible" | "cannot-tell";

export interface EligibilityRule {
  dimension: "country" | "level" | "cgpa" | "conditions";
  state: EligibilityState;
  reason: string;
  source: Source;
}

export interface EligibilityResult {
  state: EligibilityState;
  rules: EligibilityRule[];
  /** high = every rule known; medium = some can't-tell; low = core rules unknown. */
  confidence: "high" | "medium" | "low";
}

export type FactorValue = "match" | "partial" | "mismatch" | "unknown";

export interface MatchFactor {
  key: import("./config").MatchFactorKey;
  label: string;
  value: FactorValue;
  weight: number;
  /** Points earned (weight × credit); 0 when unknown. */
  contribution: number;
  reason: string;
  source: Source;
}

/** How much of the estimate rests on known facts (see MATCH_CONFIDENCE in ./config.ts). */
export type MatchConfidence = "high" | "medium" | "low";

export interface MatchV2 {
  /** 0–100, or null when there isn't enough known to estimate ("Can't tell yet"), or the listing is flagged. */
  score: number | null;
  confidence: MatchConfidence;
  eligibility: EligibilityResult;
  factors: MatchFactor[];
  /** Share of applicable weight that is known (0–1). */
  coverage: number;
  /** What to add to the profile to sharpen the estimate. */
  missingProfile: string[];
}

export type ReadinessStatus = "covered" | "in-progress" | "uncertain" | "missing";

/** What kind of preparation a requirement is (used to group readiness and gaps). */
export type PrepKind = "document" | "academic" | "language" | "statement" | "recommendation" | "cv";

export interface ReadinessItem {
  doc: string;
  label: string;
  kind: PrepKind;
  status: ReadinessStatus;
  /** How it's covered (or what's in progress). */
  via?: "vault" | "cv-builder" | "letter" | "statement" | "checklist";
  note: string;
  /** The official page says this, but Providia hasn't confirmed it ("check the official page"). */
  verify: boolean;
}

export interface ReadinessResult {
  /** 0–100, or null when the official page lists no requirements we could record. */
  pct: number | null;
  covered: number;
  total: number;
  items: ReadinessItem[];
  missing: ReadinessItem[];
  inProgress: ReadinessItem[];
  uncertain: ReadinessItem[];
  /** Covered / total per kind, so the UI can say "2 of 3 documents" separately from "statement not started". */
  byKind: Partial<Record<PrepKind, { covered: number; total: number }>>;
}

export type Lifecycle = "upcoming" | "open" | "closing-soon" | "closed";

/**
 * Trust state of one verified field (or of a whole listing). Only "verified" means a fresh, confirmed check
 * against the official source; an official URL on its own is never enough.
 */
export type VerificationState = "verified" | "recently-checked" | "needs-recheck" | "unknown" | "conflicting";

/* ---------- Why, gaps and the next best action ---------- */

export interface Reason {
  text: string;
  source: Source;
}

/** "Why am I seeing this?" built only from structured match factors and eligibility rules. */
export interface WhyResult {
  /** Factors you meet. */
  strengths: Reason[];
  /** Factors you don't meet, or conditions to read on the official page. */
  concerns: Reason[];
  /** What we don't know yet (each one is something the student can add or check). */
  unknowns: Reason[];
}

export type GapCategory =
  | "profile"
  | "eligibility-evidence"
  | "document"
  | "academic"
  | "language"
  | "statement"
  | "recommendation"
  | "cv"
  | "application-questions"
  | "deadline";

export type ActionKind =
  | "complete-profile"
  | "upload-document"
  | "draft-statement"
  | "request-recommendation"
  | "build-cv"
  | "verify-requirement"
  | "start-application"
  | "apply-now"
  | "practice-interview"
  | "track-application"
  | "find-other";

/** A step into an existing Providia tool. `startApplication` = the tool needs an application first. */
export interface ActionLink {
  kind: ActionKind;
  label: string;
  href: string;
  external?: boolean;
  startApplication?: boolean;
}

export interface Gap {
  id: string;
  category: GapCategory;
  label: string;
  detail: string;
  /** blocker = can't apply without it; important = needed to apply; info = worth knowing. */
  severity: "blocker" | "important" | "info";
  source: Source;
  action: ActionLink | null;
}

export interface NextAction {
  action: ActionLink;
  /** One sentence, built from the facts that chose this action. */
  reason: string;
  /** True when the deadline is within this action's usual lead time. */
  urgent: boolean;
}

export type { Opportunity };
