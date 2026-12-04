import type { Opportunity } from "../../data/types";
import { isOpenCatalogueCycle } from "./open-inventory";
import { kindOfOpportunity, programmeCanonicalPath } from "./taxonomy";

/** Share the same distinct open programme inventory between counts, cards and ItemList markup. */
export function openDiscoveryInventory(opportunities: readonly Opportunity[], today: string) {
  const candidates = opportunities
    .filter((opportunity) => isOpenCatalogueCycle(opportunity, today))
    .sort((a, b) => a.deadline.localeCompare(b.deadline)
      || programmeCanonicalPath(a).localeCompare(programmeCanonicalPath(b))
      || a.id.localeCompare(b.id));
  const unique = new Map<string, Opportunity>();
  for (const opportunity of candidates) {
    const path = programmeCanonicalPath(opportunity);
    if (!unique.has(path)) unique.set(path, opportunity);
  }
  const programmes = [...unique.values()];
  return {
    open: programmes.length,
    featured: programmes.slice(0, 36),
    scholarships: programmes.filter((opportunity) => ["scholarship", "bursary", "award"].includes(kindOfOpportunity(opportunity))).length,
  };
}
