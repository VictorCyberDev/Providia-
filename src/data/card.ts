import type { CardOpportunity, Opportunity, VerifiedField } from "./types";

const CHECKED_FIELDS: VerifiedField[] = ["officialSource", "applicationPortal", "deadline", "funding", "eligibility", "provider"];

/** Reduce a listing to what a card renders and what the fit label needs. Pure: safe on the server and the client. */
export function toCardOpportunity(o: Opportunity): CardOpportunity {
  const card: CardOpportunity = {
    id: o.id,
    slug: o.slug,
    title: o.title,
    summary: o.summary,
    trust: o.trust,
    country: o.country,
    continent: o.continent,
    levels: o.levels,
    fields: o.fields,
    funding: o.funding,
    deadline: o.deadline,
    deadlineUnconfirmed: o.deadlineUnconfirmed,
    rollingIntake: o.rollingIntake,
    badges: o.badges,
    eligibility: o.eligibility,
    lastVerified: o.lastVerified,
  };
  if (o.opens) card.opens = o.opens;
  if (o.minCgpa) card.minCgpa = o.minCgpa;
  if (o.type) card.type = o.type;
  if (o.sponsored) card.sponsored = o.sponsored;
  if (o.domain) card.domain = { programmeSlug: o.domain.programmeSlug };
  if (o.verification) {
    // Only status and date: the source URL and evidence text are not read by cards.
    card.verification = Object.fromEntries(
      CHECKED_FIELDS.map((f) => [f, { status: o.verification![f].status, ...(o.verification![f].checkedAt ? { checkedAt: o.verification![f].checkedAt } : {}) }]),
    ) as NonNullable<CardOpportunity["verification"]>;
  }
  return card;
}
