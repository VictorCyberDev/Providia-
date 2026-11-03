import { resultExperience } from "../academic/terms";
import type { ProvidiaUserContext } from "./types";

/**
 * Outcome-oriented profile completeness: no percentage. It says whether Providia knows enough to match, and the single
 * most useful thing to add next, each with a reason.
 */
export interface CompletenessItem {
  key: "basics" | "result" | "citizenship" | "destinations" | "documents";
  text: string;
  route: string;
}
export interface Completeness {
  headline: string;
  next: CompletenessItem[];
}

export function completenessOf(c: ProvidiaUserContext): Completeness {
  const next: CompletenessItem[] = [];
  if (!c.progress.readiness.canMatch) {
    return { headline: "Add a little more so Providia can find matches.", next: [{ key: "basics", text: c.progress.readiness.summary, route: "/onboarding" }] };
  }
  if (!c.education.academicResult) {
    const t = resultExperience(c.education.educationCountry?.value, c.education.level).term;
    next.push({ key: "result", text: `Add your ${t} to verify more scholarships.`, route: "/app/tools/cgpa" });
  }
  if (!c.identity.citizenshipCountries) next.push({ key: "citizenship", text: "Add your citizenship to check nationality restrictions.", route: "/app/me#citizenship" });
  if (!c.destinations.preferredCountries.length) next.push({ key: "destinations", text: "Add where you would like to study to rank scholarships by destination.", route: "/app/me/goals" });
  if (c.progress.activeApplicationIds.length && !c.progress.documentsAvailable.includes("transcript")) next.push({ key: "documents", text: "Add your transcript when you are ready to apply.", route: "/app/vault?add=transcript" });
  return { headline: "Enough information to find matches.", next: next.slice(0, 3) };
}
