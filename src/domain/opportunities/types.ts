import type { OpportunityDomainKind } from "@/lib/opportunity-domain.mjs";
import type { Funding, GpaScale, Requirement } from "@/data/types";

export interface OpportunityProviderEntity {
  id: string;
  slug: string;
  name: string;
  websiteUrl?: string | null;
}

export interface OpportunityProgrammeEntity {
  id: string;
  providerId: string;
  slug: string;
  name: string;
  kind: OpportunityDomainKind;
  status: "active" | "inactive" | "archived";
}

export type OpportunityCycleStatus = "live" | "closed" | "expired" | "rejected" | "archived" | "withdrawn";
export type OpportunityVerificationState =
  | "unverified"
  | "source_confirmed"
  | "verified"
  | "needs_review"
  | "source_unavailable"
  | "invalid"
  | "scam";
export type OpportunityChangeState = "unknown" | "unchanged" | "changed" | "review_required";

export interface OpportunityFundingSummary {
  type?: Funding | string | null;
  amountText?: string | null;
}

export interface OpportunityEligibilitySummary {
  countries?: "any" | string[] | null;
  note?: string | null;
  minCgpa?: { value: number; scale: GpaScale } | null;
}

/**
 * Exact application cycle beneath a permanent Programme entity.
 *
 * `legacySlug` is the current public URL key and remains frozen during M2. It is an alias, not the
 * future canonical programme URL. Fact-level provenance/source snapshots belong to M3 and are not
 * represented here beyond the current official/source URL pointers.
 */
export interface OpportunityCycleEntity {
  id: string;
  programmeId: string;
  cycleKey: string;
  legacySlug: string;
  title: string;
  status: OpportunityCycleStatus;
  opensOn?: string | null;
  deadline?: string | null;
  hostCountry?: string | null;
  levels: string[];
  fields: string[];
  destinations: string[];
  funding: OpportunityFundingSummary;
  eligibility: OpportunityEligibilitySummary;
  requirements: Requirement[];
  officialUrl?: string | null;
  applicationUrl?: string | null;
  sourceUrl?: string | null;
  verificationState: OpportunityVerificationState;
  changeState: OpportunityChangeState;
  sourceOrigin: "collector" | "editorial" | "migration";
}
