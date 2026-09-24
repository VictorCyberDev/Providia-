import { OPPORTUNITIES } from "./opportunities";
import { ARTICLES } from "./articles";
import matrix from "./requirements-matrix.json";
import type { Article, Opportunity, Requirement } from "./types";

export type { Opportunity, Article, Requirement } from "./types";
export { SCAM_SIGNALS, SCAM_PATTERNS, riskScore, riskLevel } from "./scam-signals";

export const REQUIREMENTS = matrix;
export type DocTypeId = keyof typeof matrix.documentTypes;

export function docType(id: string) {
  return (matrix.documentTypes as Record<string, { label: string; icon: string; sensitive: boolean; tip: string; vaultable: boolean }>)[id] ?? {
    label: id,
    icon: "file",
    sensitive: false,
    tip: "",
    vaultable: false,
  };
}

export const getOpportunities = (): Opportunity[] => OPPORTUNITIES;
export const getOpportunity = (idOrSlug: string): Opportunity | undefined => OPPORTUNITIES.find((o) => o.id === idOrSlug || o.slug === idOrSlug);
export const getArticles = (): Article[] => ARTICLES;
export const getArticle = (slug: string): Article | undefined => ARTICLES.find((a) => a.slug === slug);
export const isScam = (o: Opportunity) => o.scamSignals.length > 0;
export const requirementLabel = (r: Requirement) => docType(r.type).label;

/** Very small eligibility + fit model used for "match" labels. Transparent on purpose. */
export function matchScore(o: Opportunity, p: { country: string; level: string; fields: string[]; gpa: { on4: number } | null }): { score: number; reasons: string[]; blockers: string[] } {
  if (isScam(o)) return { score: 0, reasons: [], blockers: ["Scam pattern — not recommended"] };
  const reasons: string[] = [];
  const blockers: string[] = [];
  let score = 50;
  if (o.eligibleCountries === "all" || (p.country && o.eligibleCountries.includes(p.country))) {
    score += 15;
    reasons.push(o.eligibleCountries === "all" ? "Open to all countries" : "Open to your country");
  } else if (p.country) {
    blockers.push("Not open to your country of residence");
    score -= 40;
  }
  if (p.level && (o.levels.includes(p.level as never) || o.levels.includes("any"))) {
    score += 15;
    reasons.push("Matches your study level");
  } else if (p.level) {
    score -= 25;
    blockers.push("Different study level");
  }
  if (o.fields.includes("Any") || p.fields.some((f) => o.fields.includes(f))) {
    score += 10;
    reasons.push("Fits your field");
  }
  if (o.minGpa4 && p.gpa) {
    if (p.gpa.on4 >= o.minGpa4) {
      score += 10;
      reasons.push("Your grades meet the (sample) minimum");
    } else {
      score -= 10;
      blockers.push("Grades may be below the minimum — verify");
    }
  }
  return { score: Math.max(0, Math.min(99, score)), reasons, blockers };
}

/** Countries helper using Intl (no bundled list). */
export function countryName(code: string): string {
  if (code === "ONLINE") return "Online";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
