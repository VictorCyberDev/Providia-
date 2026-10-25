import { getOpportunities } from "../../src/data";
import type { Opportunity } from "../../src/data/types";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import { loadCourses, loadPaths } from "../../src/lib/learn/catalog";
import { loadSimulations } from "../../src/lib/mastery/content";
import type { DemandInput, NewsroomInput } from "../../src/domain/today/types";

/**
 * Fixtures built from the REAL data shapes: the real opportunity inventory, the real career frameworks, the real authored courses,
 * paths and simulations. The only synthetic inputs are the ones the repository has no real example of today (a recorded change, a
 * demand object), and each is a clone of a real record with one field set, named as such.
 */
/** A fixed busy day, independent of when the catalogue was last regenerated: tests must not depend on today's inventory. */
export const BUSY_DAY = "2026-10-20";

/** The real inventory shape with six records fixed to a known state, so the newsroom tests never depend on today's date. */
export const real = () => {
  const all = getOpportunities();
  const plusDays = (n: number) => new Date(Date.parse(`${BUSY_DAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  // Six real-shaped listings, set to a fixed state: three open far ahead, three closing within two weeks. All confirmed on BUSY_DAY.
  const plan = new Map(all.slice(0, 6).map((o, i) => [o.id, [200, 220, 240, 4, 9, 12][i]!]));
  const fields = ["deadline", "funding", "eligibility", "provider", "officialSource", "applicationUrl", "requirements"] as const;
  const confirm = (o: Opportunity) => Object.fromEntries(fields.map((f) => [f, { status: "confirmed", checkedAt: BUSY_DAY, source: o.officialUrl, method: "editorial", evidence: "fixture" }])) as unknown as Opportunity["verification"];
  return all.map((o) => (plan.has(o.id) ? { ...o, trust: "verified" as const, lastVerified: BUSY_DAY, verification: confirm(o), deadline: plusDays(plan.get(o.id)!) } : o));
};
/** A day long after every check, so nothing is newly verified. */
export const QUIET_DAY = "2027-06-01";

export const courses = () =>
  loadCourses().map((c) => ({ slug: c.slug, version: c.version, title: c.title, estimatedHours: c.estimatedHours, lastReviewed: c.lastReviewed, level: c.level, skills: c.skills, roles: c.roles }));

export const simulations = () =>
  loadSimulations().map((s) => ({ id: s.id, version: s.version, title: s.title, summary: s.summary, syntheticNotice: s.syntheticNotice, estimatedMinutes: s.estimatedMinutes, skills: s.skills }));

export function input(date: string, extra: Partial<NewsroomInput> = {}): NewsroomInput {
  return { date, opportunities: real(), frameworks: FRAMEWORKS, courses: courses(), paths: loadPaths(), simulations: simulations(), demand: [], ...extra };
}

/** Clone of a real verified, open listing with its deadline check marked `changed` on `when` (the repository has no real changed check yet). */
export function withRecordedChange(base: Opportunity, when: string, evidence = "The official page now shows a different closing date."): Opportunity {
  return { ...base, verification: { ...base.verification!, deadline: { ...base.verification!.deadline, status: "changed", checkedAt: when, method: "recheck", evidence } } };
}

export const demand = (over: Partial<DemandInput> & Pick<DemandInput, "id" | "intent">): DemandInput => ({ audience: "student", geography: "unknown", lifecycleStage: "explore", priorityScore: 10, distinctUsers: 12, ...over });

/** A verified, open, confirmed-deadline listing from the real data on `date`. */
export const openVerified = (date: string) => real().filter((o) => o.trust === "verified" && o.deadline >= date && o.verification?.deadline?.status === "confirmed");
