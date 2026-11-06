import { DEMO_TODAY, type Opportunity } from "@/data";
import { normalizeSearchQuery, searchOpportunities, type SearchParamsLike } from "@/lib/search";

/**
 * Public, pre-registration, verified-only funding shortlist.
 * This is a coarse screening, NOT a personal eligibility determination or a
 * probability of selection. No student data is stored in this helper.
 */
export function fitCheckQuery(params: SearchParamsLike) {
  const query = normalizeSearchQuery(params);
  const ready = Boolean(query.nationality && query.level && query.field);
  return { query, ready };
}

export function fitCheckMatches(opportunities: Opportunity[], params: SearchParamsLike, today: string = DEMO_TODAY): Opportunity[] {
  const { query, ready } = fitCheckQuery(params);
  if (!ready) return [];
  return searchOpportunities(opportunities, {
    nationality: query.nationality,
    study: query.study,
    level: query.level,
    field: query.field,
    kind: "scholarship",
  }, today).items.filter((o) =>
    o.trust === "verified"
    && o.type !== "competition"
    && o.type !== "internship"
    && /^https:\/\//.test(o.officialUrl)
    && o.verification?.officialSource?.status === "confirmed"
    && o.verification?.eligibility?.status === "confirmed"
    && o.verification?.deadline?.status === "confirmed"
    && o.lastVerified.slice(0, 10) <= today
    && o.deadline >= today
  );
}
