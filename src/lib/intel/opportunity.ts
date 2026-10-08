import type { Field, Funding, Level, Opportunity, OpportunityType } from "@/data/types";
import { listingVerification, lifecycle } from "./verification";
import type { Lifecycle, VerificationState } from "./types";

/**
 * A country-neutral view of one opportunity: everything the intelligence layer reasons about, with unknowns
 * kept explicit (null / "unknown") instead of defaulted. Works for any host country and any nationality.
 */
export interface OpportunityFacts {
  id: string;
  /** Host / destination country (ISO alpha-2), or null when online, in several countries, or not stated. */
  destination: string | null;
  region: Opportunity["continent"];
  /** Who can apply by nationality: everyone, a list of countries, or not stated on the official page. */
  openTo: "any" | string[] | "unknown";
  levels: Level[];
  fields: Field[];
  type: OpportunityType | "unknown";
  funding: Funding;
  deadline: string;
  lifecycle: Lifecycle;
  verification: VerificationState;
}

export function opportunityFacts(o: Opportunity, today: string): OpportunityFacts {
  const c = o.eligibility.countries;
  return {
    id: o.id,
    destination: o.country && o.country !== "XX" ? o.country : null,
    region: o.continent,
    openTo: c === "any" ? "any" : Array.isArray(c) && c.length ? c : "unknown",
    levels: o.levels ?? [],
    fields: o.fields ?? [],
    type: o.type && o.type !== "other" ? o.type : "unknown",
    funding: o.funding,
    deadline: o.deadline,
    lifecycle: lifecycle(o, today),
    verification: listingVerification(o, today).state,
  };
}
