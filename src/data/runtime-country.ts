import "server-only";

import { BROWSE_COUNTRIES, countrySlug, isHostedOnlyHub } from "@/components/web/countries";
import { currentUtcDay, isOpenCatalogueCycle } from "@/lib/search/open-inventory";
import type { Opportunity } from "@/data";

export function runtimeHubCountries(opportunities: Opportunity[]): string[] {
  const set = new Set<string>(BROWSE_COUNTRIES);
  for (const o of opportunities) {
    if (o.trust === "warning") continue;
    if (/^[A-Z]{2}$/.test(o.country) && o.country !== "XX") set.add(o.country);
    if (Array.isArray(o.eligibility.countries)) o.eligibility.countries.forEach((c) => set.add(c));
  }
  return [...set];
}

export function runtimeCodeFromSlug(slug: string, opportunities: Opportunity[]): string | null {
  const normalized = slug.toLowerCase();
  return runtimeHubCountries(opportunities).find((code) => countrySlug(code) === normalized) ?? null;
}

export function runtimeHubListingsFor(code: string, opportunities: Opportunity[], asOf = currentUtcDay()) {
  const open = opportunities.filter((o) => isOpenCatalogueCycle(o, asOf));
  if (isHostedOnlyHub(code)) {
    const hosted = open.filter((o) => o.country === code);
    return { own: hosted, shared: [] as Opportunity[] };
  }
  const own = open.filter((o) => o.country === code || (Array.isArray(o.eligibility.countries) && o.eligibility.countries.length <= 3 && o.eligibility.countries.includes(code)));
  const ownIds = new Set(own.map((o) => o.id));
  const shared = open.filter((o) => !ownIds.has(o.id) && (o.eligibility.countries === "any" || o.eligibility.countries.includes(code)));
  return { own, shared };
}

export function runtimeHubIndexable(code: string, opportunities: Opportunity[], asOf = currentUtcDay()): boolean {
  const { own, shared } = runtimeHubListingsFor(code, opportunities, asOf);
  return own.length >= 1 && own.length + shared.length >= 3;
}
