import { DEMO_TODAY, getOpportunities } from "@/data";
import type { CatalogueFacts } from "./outreach";

/**
 * Honest listing counts per provider for outreach content. A listing is attributed to a provider only by the permanent provider identity
 * (`domain.providerId`, M2), never by fuzzy name matching. Only verified, open, non-warning listings count. No match is a true zero.
 */
export function catalogueFacts(today: string = DEMO_TODAY, opps = getOpportunities()): CatalogueFacts {
  return {
    listingsFor(providerId) {
      const mine = opps.filter((o) => o.domain?.providerId === providerId && o.trust === "verified" && o.scamSignals.length === 0 && o.deadline >= today);
      const last = mine.map((o) => o.lastVerified).filter(Boolean).sort().at(-1) ?? null;
      return { count: mine.length, lastVerified: last };
    },
  };
}
