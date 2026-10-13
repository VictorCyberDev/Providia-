import type { Field, Funding, Level, Opportunity } from "@/data";

export type SearchKind = NonNullable<NonNullable<Opportunity["domain"]>["kind"]>;
export type SearchSort = "deadline" | "relevance";

export interface OpportunitySearchQuery {
  q: string;
  nationality: string;
  study: string;
  level: Level | "";
  field: Field | "";
  funding: Funding | "";
  kind: SearchKind | "";
  sort: SearchSort;
}

export interface OpportunitySearchDocument {
  id: string;
  providerId: string;
  providerSlug: string;
  programmeId: string;
  programmeSlug: string;
  cycleId: string;
  cycleKey: string;
  legacySlug: string;
  legacyPath: string;
  canonicalPath: string;
  title: string;
  shortTitle: string;
  summary: string;
  provider: string;
  country: string;
  levels: Level[];
  fields: Field[];
  funding: Funding;
  kind: SearchKind | "other";
  eligibilityCountries: string[] | "any";
  trust: Opportunity["trust"];
  deadline: string;
  searchableText: string;
}

export interface SearchFacetValue {
  value: string;
  count: number;
}

export interface OpportunitySearchFacets {
  study: SearchFacetValue[];
  levels: SearchFacetValue[];
  fields: SearchFacetValue[];
  funding: SearchFacetValue[];
  kinds: SearchFacetValue[];
}

export interface SearchIndexability {
  index: boolean;
  follow: boolean;
  canonical: string;
  reason: "curated-hub" | "internal-search" | "parameterized-filter" | "unknown-parameters";
}

export interface OpportunitySearchResult {
  query: OpportunitySearchQuery;
  items: Opportunity[];
  documents: OpportunitySearchDocument[];
  facets: OpportunitySearchFacets;
  indexability: SearchIndexability;
}

export interface SearchPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export type SearchParamsLike = Record<string, string | string[] | undefined>;
