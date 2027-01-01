import { countryName, type Opportunity } from "./index";

/**
 * Global search helpers: "Your nationality" (who may apply) and "Study in" (where the award is held).
 * Nationality uses each listing's eligibility.countries ("any" = open to all nationalities);
 * destination is the host country.
 */
const NATIONALITY_CODES = [
  "NG", "GH", "KE", "ZA", "EG", "ET", "UG", "TZ", "RW", "CM", "SN", "CI", "ZW", "ZM", "MW", "SL", "LR", "GM", "BJ", "TG", "MA", "TN", "DZ", "SD",
  "IN", "PK", "BD", "NP", "LK", "PH", "ID", "VN", "MY", "TH", "CN", "JP", "KR",
  "US", "CA", "MX", "BR", "CO", "AR", "CL", "PE",
  "GB", "IE", "DE", "FR", "NL", "IT", "ES", "PT", "PL", "SE", "NO", "TR", "UA",
  "SA", "AE", "IR", "IQ", "JO", "LB",
  "AU", "NZ",
];

export const NATIONALITY_OPTS: Array<{ value: string; label: string }> = NATIONALITY_CODES.map((c) => ({ value: c, label: countryName(c) })).sort((a, b) => a.label.localeCompare(b.label));

/** Can someone of this nationality apply? Empty nationality = no filter. */
export const openToNationality = (o: Opportunity, nat: string) => !nat || o.eligibility.countries === "any" || o.eligibility.countries.includes(nat);

/** Destination countries present in the listings, most listings first ("XX" = online / several). */
export function destinationsOf(list: Opportunity[]): Array<{ value: string; label: string; n: number }> {
  const m = new Map<string, number>();
  list.forEach((o) => o.country && o.country !== "XX" && m.set(o.country, (m.get(o.country) ?? 0) + 1));
  return [...m.entries()].map(([value, n]) => ({ value, label: countryName(value), n })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

const DEMONYM: Record<string, string> = {
  NG: "Nigerian", GH: "Ghanaian", KE: "Kenyan", ZA: "South African", EG: "Egyptian", ET: "Ethiopian", UG: "Ugandan", TZ: "Tanzanian", RW: "Rwandan", CM: "Cameroonian",
  IN: "Indian", PK: "Pakistani", BD: "Bangladeshi", US: "American", GB: "British", CA: "Canadian", DE: "German", FR: "French", AU: "Australian", CN: "Chinese",
};

/**
 * "Nigerian Students", "International Students" etc. for titles.
 * Collector-sourced records occasionally arrive with eligibility.countries missing or malformed; fall back to
 * "International Students" instead of throwing, so generateMetadata always returns a real title (never a blank one).
 */
export function audienceOf(o: Opportunity): string {
  const c = o?.eligibility?.countries;
  if (!c || c === "any" || !Array.isArray(c) || c.length > 6 || c.length === 0) return "International Students";
  if (c.length === 1) return DEMONYM[c[0]!] ? `${DEMONYM[c[0]!]} Students` : `Students from ${countryName(c[0]!)}`;
  return "International Students";
}
