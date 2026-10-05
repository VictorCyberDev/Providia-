import { OPPORTUNITIES } from "./opportunities";
import { COUNTRY_NAMES } from "./countries";
import type { Level, Opportunity } from "./types";

export type { Opportunity, Article, Requirement, Trust, ScamSignalId, Level, Field, Funding } from "./types";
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
export function isLocalTo(o: Opportunity, viewerCountry: string): boolean {
  if (!viewerCountry) return false;
  if (o.country === viewerCountry) return true;
  const c = o.eligibility.countries;
  return Array.isArray(c) && c.length > 0 && c.length <= 3 && c.includes(viewerCountry);
}

export function regionFor(o: Opportunity, viewerCountry: string): "local" | "africa" | "global" {
  if (isLocalTo(o, viewerCountry)) return "local";
  if (AFRICA.has(viewerCountry) && o.continent === "africa") return "africa";
  return "global";
}

export interface MatchProfile {
  country: string;
  level: Level | "";
  course: string;
  fields: string[];
  cgpa: { value: number; scale: number } | null;
}

export interface MatchResult {
  score: number;
  checks: Array<{ label: string; ok: boolean | null }>; // null = unknown / add to profile
}

/**
 * Transparent match score (Opportunities board: "Why 94%" — level ✓, course ✓, CGPA ✓, country ✓).
 * Warning listings never get a positive recommendation.
 */
export function matchScore(o: Opportunity, p: MatchProfile): MatchResult {
  const checks: MatchResult["checks"] = [];
  const levelOk = p.level ? o.levels.includes(p.level) : null;
  checks.push({ label: p.level ? `Level: ${p.level}` : "Level: add to profile", ok: levelOk });
  const fieldOk = o.fields.includes("any") || (p.fields.length ? p.fields.some((f) => o.fields.includes(f as never)) : null);
  checks.push({ label: `Course: ${o.fields.includes("any") ? "any field" : o.fields.join(", ")}`, ok: fieldOk });
  let cgpaOk: boolean | null = null;
  if (o.minCgpa) {
    if (p.cgpa && p.cgpa.scale === o.minCgpa.scale) cgpaOk = p.cgpa.value >= o.minCgpa.value;
    checks.push({
      label: p.cgpa ? `CGPA ${p.cgpa.value.toFixed(2)} ${cgpaOk === false ? "<" : "≥"} ${o.minCgpa.value}` : `CGPA ≥ ${o.minCgpa.value} / ${o.minCgpa.scale}.0`,
      ok: cgpaOk,
    });
  }
  const countryOk = o.eligibility.countries === "any" ? true : p.country ? o.eligibility.countries.includes(p.country) : null;
  checks.push({ label: o.eligibility.countries === "any" ? "Country: open to all" : `Country: ${o.eligibility.countries.join(", ")}`, ok: countryOk });

  const weights = [30, 25, 20, 25];
  let score = 30;
  [levelOk, fieldOk, cgpaOk, countryOk].forEach((ok, i) => {
    if (ok === true) score += (weights[i] ?? 0) * 0.7;
    else if (ok === null) score += (weights[i] ?? 0) * 0.35;
    else score -= (weights[i] ?? 0) * 0.6;
  });
  // Small, explainable differentiators so equally eligible awards don't all read the same.
  if (o.fields.includes("any") && fieldOk) score -= 4; // general awards fit less specifically
  if (o.trust === "unverified") score -= 6;
  if (o.funding === "partial" || o.funding === "travel") score -= 3;
  if (o.minCgpa && p.cgpa && p.cgpa.scale === o.minCgpa.scale && cgpaOk) score += Math.min(3, (p.cgpa.value - o.minCgpa.value) * 3);
  score -= o.requirements.filter((r) => r.status === "verify").length;
  if (o.trust === "warning") score = Math.min(score, 40);
  return { score: Math.max(5, Math.min(96, Math.round(score))), checks };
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
