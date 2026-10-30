/**
 * Country helpers for the public web (hubs, landing chips, pricing currency).
 * Pure functions: safe on the server and the client.
 */
import { countryName, getOpportunities } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";

/** Countries shown as "Browse by country" chips (LandingDesktop board order). */
export const BROWSE_COUNTRIES = ["US", "GB", "CA", "DE", "AU", "IN", "NG", "GH", "KE", "ZA", "CN"] as const;

/** "United Kingdom" → "united-kingdom". */
export function countrySlug(code: string): string {
  return countryName(code)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Every country a hub can exist for: browse chips + any host/eligible country in the data. */
export function hubCountries(): string[] {
  const set = new Set<string>(BROWSE_COUNTRIES);
  for (const o of getOpportunities()) {
    if (o.trust === "warning") continue;
    if (/^[A-Z]{2}$/.test(o.country) && o.country !== "XX") set.add(o.country);
    if (Array.isArray(o.eligibility.countries)) o.eligibility.countries.forEach((c) => set.add(c));
  }
  return [...set];
}

/**
 * What a country hub would list: awards held in the country or reserved for its applicants ("own"), and open
 * awards that merely include it among many eligible countries or are open to everyone ("shared").
 */
export function hubListings(code: string) {
  const open = getOpportunities().filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0);
  const own = open.filter((o) => o.country === code || (Array.isArray(o.eligibility.countries) && o.eligibility.countries.length <= 3 && o.eligibility.countries.includes(code)));
  const ownIds = new Set(own.map((o) => o.id));
  const shared = open.filter((o) => !ownIds.has(o.id) && (o.eligibility.countries === "any" || o.eligibility.countries.includes(code)));
  return { own, shared };
}

/**
 * Hubs that list only opportunities hosted in the country (opportunity.country === code), with no "open to everyone"
 * block. Opt-in per hub: every hub not named here keeps the default behaviour of hubListings().
 */
const HOSTED_ONLY_HUBS: ReadonlySet<string> = new Set(["US"]);

export const isHostedOnlyHub = (code: string): boolean => HOSTED_ONLY_HUBS.has(code);

/** What a hub page actually lists: hosted-only hubs get just the awards hosted there, all others get hubListings(). */
export function hubListingsFor(code: string) {
  if (!isHostedOnlyHub(code)) return hubListings(code);
  const hosted = getOpportunities().filter((o) => o.trust !== "warning" && daysLeft(o.deadline) >= 0 && o.country === code);
  return { own: hosted, shared: [] as typeof hosted };
}

/**
 * Only hubs with their own content are offered to search engines: at least one award of their own and three
 * open in total. Others stay useful to visitors but are noindex, so Google doesn't see dozens of near-identical pages.
 */
export function hubIndexable(code: string): boolean {
  const { own, shared } = hubListingsFor(code);
  return own.length >= 1 && own.length + shared.length >= 3;
}

export function codeFromSlug(slug: string): string | null {
  const s = slug.toLowerCase();
  return hubCountries().find((c) => countrySlug(c) === s) ?? null;
}

const DEMONYM: Record<string, string> = {
  NG: "Nigerian",
  GH: "Ghanaian",
  KE: "Kenyan",
  ZA: "South African",
  IN: "Indian",
  GB: "UK",
  US: "US",
  CA: "Canadian",
  DE: "German",
  AU: "Australian",
  CN: "Chinese",
  EG: "Egyptian",
  RW: "Rwandan",
  UG: "Ugandan",
  TZ: "Tanzanian",
  ET: "Ethiopian",
  SN: "Senegalese",
  CM: "Cameroonian",
};

export function demonym(code: string): string {
  return DEMONYM[code] ?? countryName(code);
}

/** Countries whose name reads better with "the" ("Scholarships in the United Kingdom"). */
export function countryInName(code: string): string {
  const name = countryName(code);
  return ["GB", "US", "AE", "NL", "PH", "CZ"].includes(code) ? `the ${name}` : name;
}

/* ---------- Currency (Pricing: currency label from detected country) ---------- */

const CURRENCY: Record<string, string> = {
  NG: "NGN",
  GH: "GHS",
  KE: "KES",
  ZA: "ZAR",
  EG: "EGP",
  UG: "UGX",
  TZ: "TZS",
  RW: "RWF",
  ET: "ETB",
  IN: "INR",
  GB: "GBP",
  US: "USD",
  CA: "CAD",
  AU: "AUD",
  CN: "CNY",
  CH: "CHF",
};
const EURO = new Set(["DE", "FR", "IT", "ES", "NL", "BE", "AT", "IE", "PT", "FI", "GR", "LU", "SK", "SI", "EE", "LV", "LT", "MT", "CY", "HR"]);

export function currencyFor(code: string): string {
  if (EURO.has(code)) return "EUR";
  return CURRENCY[code] ?? "USD";
}

export function currencySymbol(currency: string): string {
  try {
    const parts = new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0);
    return parts.find((p) => p.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

/* ---------- Consent regions ---------- */

/** EEA + UK + Switzerland → IAB TCF variant of the cookie banner (Cookies board 11.3). */
export const TCF_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO", "GB", "CH",
]);
