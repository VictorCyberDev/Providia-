import { OPPORTUNITIES } from "./opportunities";
import { COUNTRY_NAMES } from "./countries";
export { COUNTRY_NAMES, countryCodeFromName, countryMatchesRegion } from "./countries";
import type { Opportunity } from "./types";

export type { CardOpportunity, Opportunity, Article, Requirement, Trust, ScamSignalId, Level, Field, Funding } from "./types";
export { toCardOpportunity } from "./card";
export { SCAM_SIGNALS, SCAM_SIGNAL_ORDER, SCAM_PATTERNS, checkText } from "./scam-signals";
export { DOC_TYPES, docLabel } from "./doc-types";

declare global {
  interface Window {
    /** The date the server used to render this page (set in the root layout before any script runs). */
    __PV_TODAY?: string;
  }
}

/**
 * Today's date (ISO). Deadlines, "days left" and badges are computed from it. Name kept for existing imports.
 * In the browser it is the date the page was rendered with, so pre-built pages hydrate without mismatches
 * (public pages are re-rendered at least hourly, so it is never more than an hour old).
 */
const rendered = typeof window !== "undefined" ? window.__PV_TODAY : undefined;
export const DEMO_TODAY = rendered && /^\d{4}-\d{2}-\d{2}$/.test(rendered) ? rendered : new Date().toISOString().slice(0, 10);

export const getOpportunities = (): Opportunity[] => OPPORTUNITIES;
export const getOpportunity = (slug: string): Opportunity | undefined => OPPORTUNITIES.find((o) => o.slug === slug || o.id === slug);
export const isWarning = (o: Opportunity) => o.trust === "warning";

const AFRICA = new Set(["NG", "GH", "KE", "ZA", "EG", "ET", "TZ", "UG", "RW", "SN", "CI", "CM", "ZM", "ZW", "MA", "TN", "BW", "NA", "MW", "BJ", "TG", "SL", "LR", "GM"]);

/**
 * Local = in the viewer's own country, or only open to a handful of countries that include theirs
 * (e.g. "for Nigerians" programmes hosted abroad). Africa = same continent (for African viewers).
 * Global = everything else. Works for any country the viewer is in.
 */
export function isLocalTo(o: Pick<Opportunity, "country" | "eligibility">, viewerCountry: string): boolean {
  if (!viewerCountry) return false;
  if (o.country === viewerCountry) return true;
  const c = o.eligibility.countries;
  return Array.isArray(c) && c.length > 0 && c.length <= 3 && c.includes(viewerCountry);
}

export function regionFor(o: Pick<Opportunity, "country" | "eligibility" | "continent">, viewerCountry: string): "local" | "africa" | "global" {
  if (isLocalTo(o, viewerCountry)) return "local";
  if (AFRICA.has(viewerCountry) && o.continent === "africa") return "africa";
  return "global";
}

export function countryName(code: string): string {
  if (!code) return "Unknown";
  if (code === "XX") return "Several countries";
  try {
    return COUNTRY_NAMES[code] ?? new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
