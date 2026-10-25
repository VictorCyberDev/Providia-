export type OpportunityDomainKind =
  | "scholarship"
  | "bursary"
  | "fellowship"
  | "grant"
  | "award"
  | "competition"
  | "internship"
  | "graduate_programme"
  | "traineeship"
  | "apprenticeship"
  | "job"
  | "accelerator"
  | "research_opportunity"
  | "exchange"
  | "training"
  | "conference"
  | "other";

export interface OpportunityDomainIdentity {
  providerId: string;
  providerSlug: string;
  programmeId: string;
  programmeSlug: string;
  cycleId: string;
  cycleKey: string;
  kind: OpportunityDomainKind;
  legacySlug: string;
}

export interface OpportunityDomainInput {
  id?: string;
  slug?: string;
  title?: string;
  shortTitle?: string;
  provider?: string;
  type?: string;
  officialUrl?: string;
  domain?: Partial<OpportunityDomainIdentity> & { kind?: OpportunityDomainKind };
}

export const OPPORTUNITY_DOMAIN_KINDS: readonly OpportunityDomainKind[];
export function domainSlug(value: unknown): string;
export function cycleKeyOf(record: OpportunityDomainInput): string;
export function programmeSlugOf(record: OpportunityDomainInput): string;
export function opportunityDomainKind(record: OpportunityDomainInput): OpportunityDomainKind;
export function deriveOpportunityDomain(record: OpportunityDomainInput): OpportunityDomainIdentity;
