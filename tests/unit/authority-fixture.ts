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
export const real = () => getOpportunities();

/** The most recent lastVerified date in the real inventory: the day on which "newly verified" has something to show. */
export const BUSY_DAY = real().map((o) => o.lastVerified).sort().pop()!.slice(0, 10);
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
