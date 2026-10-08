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

export interface MatchV2 {
  /** 0–100, or null when there isn't enough known to estimate ("Can't tell yet"), or the listing is flagged. */
  score: number | null;
  eligibility: EligibilityResult;
  factors: MatchFactor[];
  /** Share of applicable weight that is known (0–1). */
  coverage: number;
  /** What to add to the profile to sharpen the estimate. */
  missingProfile: string[];
}

export type ReadinessStatus = "covered" | "in-progress" | "uncertain" | "missing";

export interface ReadinessItem {
  doc: string;
  label: string;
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
}

export type Lifecycle = "upcoming" | "open" | "closing-soon" | "closed";

export type { Opportunity };
