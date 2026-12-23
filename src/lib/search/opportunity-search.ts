import { countryName, DEMO_TODAY, type Field, type Funding, type Level, type Opportunity } from "@/data";
import { currentProgrammeOpportunities, kindOfOpportunity, programmeCanonicalPath, programmeIdOf, programmeSlugOf } from "./taxonomy";
import type {
  OpportunitySearchDocument,
  OpportunitySearchFacets,
  OpportunitySearchQuery,
  OpportunitySearchResult,
  SearchFacetValue,
  SearchKind,
  SearchParamsLike,
} from "./types";

const LEVELS = new Set<Level>(["secondary", "undergraduate", "postgraduate"]);
const FIELDS = new Set<Field>(["engineering", "medicine", "law", "business", "science", "computing", "arts", "any"]);
const FUNDING = new Set<Funding>(["full", "partial", "stipend", "travel", "non_monetary"]);
const KINDS = new Set<SearchKind>([
  "scholarship",
  "bursary",
  "fellowship",
  "grant",
  "award",
  "competition",
  "internship",
  "apprenticeship",
  "graduate_programme",
  "traineeship",
  "accelerator",
  "research_opportunity",
  "exchange",
  "training",
  "conference",
  "job",
  "other",
]);

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] ?? "" : value ?? "");
const countryCode = (value: string | string[] | undefined) => {
  const normalized = first(value).trim().toUpperCase();
  return /^[A-Z]{2}$/.test(normalized) ? normalized : "";
};
const enumValue = <T extends string>(value: string | string[] | undefined, allowed: Set<T>): T | "" => {
  const normalized = first(value).trim().toLowerCase() as T;
  return allowed.has(normalized) ? normalized : "";
};
const cleanQuery = (value: string | string[] | undefined) => first(value).trim().replace(/\s+/g, " ").slice(0, 120);
const normalizeText = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

export function normalizeSearchQuery(params: SearchParamsLike): OpportunitySearchQuery {
  const q = cleanQuery(params.q);
  return {
    q,
    nationality: countryCode(params.nationality),
    study: countryCode(params.study),
    level: enumValue(params.level, LEVELS),
    field: enumValue(params.field, FIELDS),
    funding: enumValue(params.funding, FUNDING),
    kind: enumValue(params.kind, KINDS),
    sort: q ? "relevance" : "deadline",
  };
}

/**
 * Search-engine policy for the generic scholarship hub.
 * Curated route families own indexable demand. Arbitrary query/filter combinations remain crawlable so
 * `noindex` can be observed, but canonical-collapse to the hub instead of becoming programmatic SEO pages.
 */
export function searchIndexability(params: SearchParamsLike) {
  const known = new Set(["q", "nationality", "study", "level", "field", "funding", "kind", "page"]);
  const keys = Object.entries(params).filter(([, value]) => first(value).trim()).map(([key]) => key);
  if (keys.length === 0) return { index: true, follow: true, canonical: "/scholarships", reason: "curated-hub" as const };
  if (keys.some((key) => !known.has(key))) return { index: false, follow: true, canonical: "/scholarships", reason: "unknown-parameters" as const };
  if (keys.includes("q")) return { index: false, follow: true, canonical: "/scholarships", reason: "internal-search" as const };
  return { index: false, follow: true, canonical: "/scholarships", reason: "parameterized-filter" as const };
}

export function toSearchDocument(o: Opportunity): OpportunitySearchDocument {
  const domain = o.domain;
  const kind = kindOfOpportunity(o);
  const searchableText = normalizeText([
    o.title,
    o.shortTitle,
    o.summary,
    o.provider,
    countryName(o.country),
    ...o.levels,
    ...o.fields,
    o.funding,
    ...(o.subjectTags ?? []),
    kind,
  ].join(" "));

  return {
    id: domain?.cycleId ?? o.id,
    providerId: domain?.providerId ?? `legacy-provider:${normalizeText(o.provider).replace(/ /g, "-")}`,
    providerSlug: domain?.providerSlug ?? normalizeText(o.provider).replace(/ /g, "-"),
    programmeId: programmeIdOf(o),
    programmeSlug: programmeSlugOf(o),
    cycleId: domain?.cycleId ?? `legacy-cycle:${o.id}`,
    cycleKey: domain?.cycleKey ?? "legacy",
    legacySlug: domain?.legacySlug ?? o.slug,
    legacyPath: `/s/${o.slug}`,
    canonicalPath: programmeCanonicalPath(o),
    title: o.title,
    shortTitle: o.shortTitle,
    summary: o.summary,
    provider: o.provider,
    country: o.country,
    levels: [...o.levels],
    fields: [...o.fields],
    funding: o.funding,
    kind,
    eligibilityCountries: Array.isArray(o.eligibility.countries) ? [...o.eligibility.countries] : "any",
    trust: o.trust,
    deadline: o.deadline,
    searchableText,
  };
}

function lexicalScore(doc: OpportunitySearchDocument, rawQuery: string) {
  const phrase = normalizeText(rawQuery);
  if (!phrase) return 0;
  const title = normalizeText(doc.title);
  const shortTitle = normalizeText(doc.shortTitle);
  const provider = normalizeText(doc.provider);
  const country = normalizeText(countryName(doc.country));
  const summary = normalizeText(doc.summary);
  const tokens = [...new Set(phrase.split(" ").filter((token) => token.length >= 2))];

  let score = 0;
  if (title === phrase || shortTitle === phrase) score += 140;
  if (title.includes(phrase)) score += 80;
  if (shortTitle.includes(phrase)) score += 65;
  if (provider.includes(phrase)) score += 45;
  if (country.includes(phrase)) score += 30;
  if (summary.includes(phrase)) score += 18;
  for (const token of tokens) {
    if (title.includes(token)) score += 18;
    if (shortTitle.includes(token)) score += 14;
    if (provider.includes(token)) score += 10;
    if (country.includes(token)) score += 8;
    if (doc.fields.some((field) => normalizeText(field).includes(token))) score += 7;
    if (normalizeText(doc.kind).includes(token)) score += 6;
    if (summary.includes(token)) score += 3;
  }
  return score;
}

function facet(rows: OpportunitySearchDocument[], values: (doc: OpportunitySearchDocument) => string[]): SearchFacetValue[] {
  const counts = new Map<string, number>();
  for (const row of rows) for (const value of new Set(values(row).filter(Boolean))) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function facets(rows: OpportunitySearchDocument[]): OpportunitySearchFacets {
  return {
    study: facet(rows, (doc) => (doc.country === "XX" ? [] : [doc.country])),
    levels: facet(rows, (doc) => doc.levels),
    fields: facet(rows, (doc) => doc.fields),
    funding: facet(rows, (doc) => doc.funding === "unknown" ? [] : [doc.funding]),
    kinds: facet(rows, (doc) => [doc.kind]),
  };
}

const eligibleFor = (doc: OpportunitySearchDocument, nationality: string) => !nationality || doc.eligibilityCountries === "any" || doc.eligibilityCountries.includes(nationality);

/**
 * Deterministic M5 search foundation. Results are one active/upcoming cycle per permanent programme.
 * This deliberately does not infer user eligibility, probability, readiness, or personalized priority (M7).
 */
export function searchOpportunities(opportunities: Opportunity[], params: SearchParamsLike, today = DEMO_TODAY): OpportunitySearchResult {
  const query = normalizeSearchQuery(params);
  const indexed = currentProgrammeOpportunities(opportunities.filter((o) => o.trust === "verified"), today)
    .filter((o) => o.trust === "verified" && (o.deadline ? o.deadline >= today : o.deadlineUnconfirmed === true))
    .map((opportunity) => ({ opportunity, document: toSearchDocument(opportunity) }))
    .filter(({ document }) => eligibleFor(document, query.nationality))
    .filter(({ document }) => !query.study || document.country === query.study)
    .filter(({ document }) => !query.level || document.levels.includes(query.level))
    .filter(({ document }) => !query.field || document.fields.includes(query.field) || document.fields.includes("any"))
    .filter(({ document }) => !query.funding || document.funding === query.funding)
    .filter(({ document }) => !query.kind || document.kind === query.kind)
    .map((row) => ({ ...row, score: lexicalScore(row.document, query.q) }))
    .filter(({ score }) => !query.q || score > 0)
    .sort((a, b) => {
      if (query.q && b.score !== a.score) return b.score - a.score;
      const deadline = (a.document.deadline || "9999-12-31").localeCompare(b.document.deadline || "9999-12-31");
      return deadline || a.document.programmeId.localeCompare(b.document.programmeId);
    });

  const documents = indexed.map((row) => row.document);
  return {
    query,
    items: indexed.map((row) => row.opportunity),
    documents,
    facets: facets(documents),
    indexability: searchIndexability(params),
  };
}
