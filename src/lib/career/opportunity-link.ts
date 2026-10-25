import { OPPORTUNITIES } from "@/data/opportunities";
import { OPPORTUNITY_DISCLAIMER } from "./copy";

/**
 * Opportunities related to a career role. HONEST BY DESIGN: the only link available today is the role's field of work against the `fields` and
 * `type` the opportunity catalogue already records. A match is "Related by field", never eligibility, never fit, never a recommendation that
 * the learner should apply. Eligibility stays with the eligibility engine (M7) on the opportunity's own page.
 *
 * Contract for the launch workstream: keep `relatedOpportunities(role, options)` and the result shape; deepen the matching behind it (for
 * example by joining Passport and eligibility), and change `basis` only when the matching really changes.
 *
 * Rules that are tested: expired deadlines are dropped, scam-flagged listings (trust "warning") are never returned, the catch-all field "any"
 * never counts as a match (it would relate everything to everything), and a role with no honest link returns an empty list with the reason.
 */
export const RELATED_BASIS = "Related by field" as const;

export interface RoleLinkInput {
  id: string;
  family: string;
  vertical: string;
}

export interface OpportunityLike {
  slug: string;
  title: string;
  provider: string;
  fields: readonly string[];
  type?: string;
  deadline: string;
  trust: string;
  funding?: string;
}

export interface RelatedOpportunity {
  slug: string;
  title: string;
  provider: string;
  type: string | null;
  deadline: string;
  trust: string;
  href: string;
  /** What was matched, e.g. "field: computing". */
  matchedOn: string[];
  basis: typeof RELATED_BASIS;
}

export interface OpportunityLinkResult {
  basis: typeof RELATED_BASIS;
  /** Always present: what this list does and does not mean. */
  note: string;
  items: RelatedOpportunity[];
  /** Matches before the display limit. */
  total: number;
  /** Set when the list is empty for a reason the learner should know. */
  emptyReason: string | null;
}

export interface LinkOptions {
  /** ISO date (YYYY-MM-DD). Listings whose deadline is before it are dropped. */
  today: string;
  limit?: number;
  /** Defaults to the live catalogue. Tests inject fixtures. */
  source?: readonly OpportunityLike[];
}

interface Relation {
  fields: string[];
  types: string[];
}

const BY_VERTICAL: Record<string, Relation> = {
  ai: { fields: ["computing"], types: [] },
  sw: { fields: ["computing"], types: [] },
  lead: { fields: ["business"], types: [] },
  career: { fields: [], types: [] },
};

/** Role-specific relations. The catalogue records academic and professional fields plus a type; anything finer would be invented. */
const BY_ROLE: Record<string, Relation> = {
  "product-designer": { fields: ["computing", "arts"], types: [] },
  "ux-researcher": { fields: ["computing", "arts"], types: [] },
  "early-career-job-seeker": { fields: [], types: ["internship", "graduate_program"] },
  "scholarship-applicant": { fields: [], types: ["scholarship"] },
  "fellowship-applicant": { fields: [], types: ["fellowship"] },
  "research-degree-applicant": { fields: [], types: ["research", "graduate_program"] },
};

export function relationFor(role: RoleLinkInput): Relation {
  return BY_ROLE[role.id] ?? BY_VERTICAL[role.vertical] ?? { fields: [], types: [] };
}

/** Pure matching over a list. Exposed for tests; `relatedOpportunities` is the public entry point. */
export function matchRelated(role: RoleLinkInput, list: readonly OpportunityLike[], today: string, limit = 6): OpportunityLinkResult {
  const rel = relationFor(role);
  if (!rel.fields.length && !rel.types.length) {
    return { basis: RELATED_BASIS, note: OPPORTUNITY_DISCLAIMER, items: [], total: 0, emptyReason: "No field or opportunity type in the catalogue relates honestly to this role, so none are listed. Browse Explore instead." };
  }
  const hits: RelatedOpportunity[] = [];
  for (const o of list) {
    if (o.trust === "warning") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.deadline) || o.deadline < today) continue;
    const matchedOn: string[] = [];
    for (const f of rel.fields) if (f !== "any" && o.fields.includes(f)) matchedOn.push(`field: ${f}`);
    if (o.type && rel.types.includes(o.type)) matchedOn.push(`type: ${o.type.replace("_", " ")}`);
    if (!matchedOn.length) continue;
    hits.push({ slug: o.slug, title: o.title, provider: o.provider, type: o.type && o.type !== "other" ? o.type : null, deadline: o.deadline, trust: o.trust, href: `/app/s/${o.slug}`, matchedOn, basis: RELATED_BASIS });
  }
  hits.sort((a, b) => a.deadline.localeCompare(b.deadline) || a.slug.localeCompare(b.slug));
  return {
    basis: RELATED_BASIS,
    note: OPPORTUNITY_DISCLAIMER,
    items: hits.slice(0, limit),
    total: hits.length,
    emptyReason: hits.length ? null : "No open listing in the catalogue is related to this role right now.",
  };
}

export function relatedOpportunities(role: RoleLinkInput, options: LinkOptions): OpportunityLinkResult {
  return matchRelated(role, options.source ?? (OPPORTUNITIES as unknown as OpportunityLike[]), options.today, options.limit);
}
