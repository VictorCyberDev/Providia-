import { DEMO_TODAY, type Opportunity } from "@/data";
import { SEARCH_TAXONOMIES, currentProgrammeOpportunities, programmeCanonicalPath, programmeIdOf, taxonomyIndexable } from "./taxonomy";

export type SearchSurfaceType = "programme" | "taxonomy" | "country" | "topic";
export type SearchSurfaceDecision = "index" | "noindex" | "consolidate";
export type SearchDemandSource = "search_console" | "internal_search" | "zero_result" | "profile" | "seasonality" | "outcome" | "editorial";

export interface SearchDemandSignal { query: string; source: SearchDemandSource; score: number; intentKey?: string; }
export interface SearchSurfaceCandidate { id: string; type: SearchSurfaceType; path: string; intentKey: string; priority: number; inventoryCount: number; indexable: boolean; decision: SearchSurfaceDecision; reasons: string[]; }
export interface QueryOwnership { intentKey: string; ownerPath: string; competingPaths: string[]; }
export interface CannibalizationConflict { intentKey: string; ownerPath: string; competingPaths: string[]; }
export interface DemandObservation { query: string; source: SearchDemandSource; score: number; ownerPath: string | null; action: "improve-owner" | "observe"; }
export interface SearchSurfaceCompilation { surfaces: SearchSurfaceCandidate[]; ownership: QueryOwnership[]; conflicts: CannibalizationConflict[]; observations: DemandObservation[]; }

const normalizeIntent = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function programmeSurfaceCandidates(opportunities: Opportunity[], today = DEMO_TODAY): SearchSurfaceCandidate[] {
  return currentProgrammeOpportunities(opportunities, today).map((opportunity) => ({
    id: `programme-surface:${programmeIdOf(opportunity)}`,
    type: "programme",
    path: programmeCanonicalPath(opportunity),
    intentKey: programmeIdOf(opportunity),
    priority: 100,
    inventoryCount: 1,
    indexable: opportunity.trust !== "warning",
    decision: opportunity.trust !== "warning" ? "index" : "noindex",
    reasons: opportunity.trust !== "warning" ? ["permanent-programme-identity", "distinct-entity"] : ["warning-listing"],
  }));
}

export function taxonomySurfaceCandidates(opportunities: Opportunity[], today = DEMO_TODAY): SearchSurfaceCandidate[] {
  return SEARCH_TAXONOMIES.map((taxonomy) => {
    const inventory = currentProgrammeOpportunities(opportunities, today).filter((opportunity) => {
      if (opportunity.deadline < today) return false;
      if (!taxonomy.kinds) return true;
      return taxonomy.kinds.includes(opportunity.domain?.kind ?? "other");
    });
    const indexable = taxonomyIndexable(opportunities, taxonomy.slug, today);
    return {
      id: `taxonomy:${taxonomy.slug}`,
      type: "taxonomy" as const,
      path: `/${taxonomy.slug}`,
      intentKey: `taxonomy:${taxonomy.slug}`,
      priority: 60,
      inventoryCount: inventory.length,
      indexable,
      decision: indexable ? "index" as const : "noindex" as const,
      reasons: indexable ? ["approved-taxonomy", "inventory-rich"] : ["approved-taxonomy", "thin-inventory"],
    };
  });
}

export function resolveQueryOwnership(surfaces: SearchSurfaceCandidate[]): QueryOwnership[] {
  const grouped = new Map<string, SearchSurfaceCandidate[]>();
  for (const surface of surfaces.filter((surface) => surface.indexable)) grouped.set(surface.intentKey, [...(grouped.get(surface.intentKey) ?? []), surface]);
  return [...grouped.entries()].map(([intentKey, candidates]) => {
    const ordered = [...candidates].sort((a, b) => b.priority - a.priority || a.path.localeCompare(b.path));
    return { intentKey, ownerPath: ordered[0]!.path, competingPaths: ordered.slice(1).map((candidate) => candidate.path) };
  });
}

export function detectCannibalization(ownership: QueryOwnership[]): CannibalizationConflict[] {
  return ownership.filter((owner) => owner.competingPaths.length > 0).map((owner) => ({ ...owner }));
}

/** Demand can improve an approved owner or remain observed; it never creates an indexable URL by itself. */
export function compileDemandObservations(signals: SearchDemandSignal[], ownership: QueryOwnership[]): DemandObservation[] {
  const owners = new Map(ownership.map((owner) => [owner.intentKey, owner.ownerPath]));
  return signals.map((signal) => {
    const intentKey = signal.intentKey ?? `query:${normalizeIntent(signal.query)}`;
    const ownerPath = owners.get(intentKey) ?? null;
    return { query: signal.query, source: signal.source, score: Math.max(0, signal.score), ownerPath, action: ownerPath ? "improve-owner" as const : "observe" as const };
  }).sort((a, b) => b.score - a.score || a.query.localeCompare(b.query));
}

export function compileSearchSurfaces(opportunities: Opportunity[], extras: SearchSurfaceCandidate[] = [], signals: SearchDemandSignal[] = [], today = DEMO_TODAY): SearchSurfaceCompilation {
  const surfaces = [...programmeSurfaceCandidates(opportunities, today), ...taxonomySurfaceCandidates(opportunities, today), ...extras];
  const ownership = resolveQueryOwnership(surfaces);
  return { surfaces, ownership, conflicts: detectCannibalization(ownership), observations: compileDemandObservations(signals, ownership) };
}
