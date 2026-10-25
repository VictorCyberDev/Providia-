import { DEMO_TODAY } from "@/data";
import type { CareerFramework } from "@/domain/career/types";
import { getEdition } from "@/lib/today/public";
import { loadEditionInputs, loadNewsroomInputs } from "./dynamic-source";
import { buildEntityIndex, type CourseInput, type EntityIndex, type HubInput, type NewsroomInput, type PathInput } from "./entities";
import { liveSwitch, type LiveSwitch } from "./flags";
import { loadDiscoverySource } from "./source";
import { graphVerdicts } from "./verdicts";

/**
 * The index used by every MACHINE surface: sitemaps, feeds, the public API and IndexNow. Server only.
 *
 * It is the synchronous curriculum/opportunity index plus the things that need the database or a live compile (newsroom items,
 * archived editions, index pages), plus the page verdicts of the graph pages, so a type is listed only for URLs whose page really
 * renders, and a noindex page is never advertised. Memoised for a short time because the newsroom changes daily; the catalogues
 * only change on deploy.
 */
const TTL_MS = 10 * 60_000;
let cached: { key: string; at: number; promise: Promise<EntityIndex> } | null = null;

const maxDate = (values: Array<string | null | undefined>) => values.filter((v): v is string => Boolean(v)).sort().pop() ?? null;

/** Pure: the index pages and what is true about them today. An index page with nothing to list is not offered to search engines. */
export function hubInputs(args: { courses: CourseInput[]; paths: PathInput[]; frameworks: CareerFramework[]; newsroom: NewsroomInput[]; todayUpdatedOn: string | null }): HubInput[] {
  const { courses, paths, frameworks, newsroom } = args;
  const reviewed = maxDate(frameworks.map((f) => f.info.reviewedOn));
  const reviewedBySlug = new Map(courses.map((c) => [c.slug, c.lastReviewed]));
  const roles = frameworks.reduce((n, f) => n + f.roles.length, 0);
  const skills = frameworks.reduce((n, f) => n + f.skills.length, 0);
  const competencies = frameworks.reduce((n, f) => n + f.competencies.length, 0);
  const frameworkBasis = "date the career framework was last reviewed";
  return [
    { key: "learn", title: "Providia Learn", summary: `${courses.length} authored ${courses.length === 1 ? "course" : "courses"} with lessons, checkpoint questions, an assessment and a project. Reading is free.`, updatedAt: maxDate(courses.map((c) => c.lastReviewed)), updatedBasis: "latest review date among the published courses", indexable: courses.length > 0, attributes: { courseCount: courses.length } },
    { key: "learn-paths", title: "Learning paths", summary: `${paths.length} ordered ${paths.length === 1 ? "sequence" : "sequences"} of Providia courses mapped to roles.`, updatedAt: maxDate(paths.flatMap((p) => p.steps.map((s) => reviewedBySlug.get(s.course)))), updatedBasis: "latest review date among the courses the paths sequence", indexable: paths.length > 0, attributes: { pathCount: paths.length } },
    { key: "careers", title: "Careers", summary: `${roles} roles in Providia's authored career framework, with the skills each uses.`, updatedAt: reviewed, updatedBasis: frameworkBasis, indexable: roles > 0, attributes: { roleCount: roles } },
    { key: "skills", title: "Skills", summary: `${skills} skills in Providia's authored career framework, grouped by competency.`, updatedAt: reviewed, updatedBasis: frameworkBasis, indexable: skills > 0, attributes: { skillCount: skills } },
    { key: "competencies", title: "Competencies", summary: `${competencies} competencies that group the skills of Providia's authored career framework.`, updatedAt: reviewed, updatedBasis: frameworkBasis, indexable: competencies > 0, attributes: { competencyCount: competencies } },
    { key: "newsroom", title: "Newsroom", summary: `${newsroom.length} newsroom ${newsroom.length === 1 ? "item" : "items"}, each citing the official page it was recorded from.`, updatedAt: maxDate(newsroom.map((n) => n.updatedOn ?? n.editionDate)), updatedBasis: "latest date a fact in a newsroom item was checked against its official page", indexable: newsroom.length > 0, attributes: { itemCount: newsroom.length } },
    { key: "today", title: "Providia Today", summary: "The day's checked opportunities, recorded changes and closing deadlines.", updatedAt: args.todayUpdatedOn, updatedBasis: "latest date a fact in today's edition was checked against its official page", indexable: true },
    { key: "partners", title: "Partners", summary: "Free, checked opportunity tools that partners can embed on their own sites, and how campus ambassadors work.", updatedAt: null, updatedBasis: "this page carries no recorded date", indexable: true },
    { key: "partner-widgets", title: "Partner widgets", summary: "Live previews and embed code for Providia's four read-only widgets.", updatedAt: null, updatedBasis: "this page carries no recorded date", indexable: true },
  ];
}

async function build(today: string, isLive: LiveSwitch): Promise<EntityIndex> {
  const base = loadDiscoverySource(today);
  const [newsroom, editions, edition] = await Promise.all([
    loadNewsroomInputs(today),
    loadEditionInputs(today),
    getEdition(today).catch(() => null),
  ]);
  let pageVerdicts: Record<string, "ok" | "noindex" | "missing"> | undefined;
  try {
    pageVerdicts = graphVerdicts();
  } catch {
    pageVerdicts = undefined; // verdicts unavailable: the synchronous rules still hold, nothing is dropped
  }
  const hubs = hubInputs({ courses: base.courses, paths: base.paths, frameworks: base.frameworks, newsroom, todayUpdatedOn: edition?.view.updatedOn ?? null });
  return buildEntityIndex({ ...base, newsroom, editions, hubs, pageVerdicts }, { isLive });
}

export function getPublicIndex(options: { today?: string; isLive?: LiveSwitch; ttlMs?: number } = {}): Promise<EntityIndex> {
  const today = options.today ?? DEMO_TODAY;
  if (options.isLive) return build(today, options.isLive);
  const key = `${today}|${process.env.DISCOVERY_ENTITIES ?? ""}|${process.env.NEXT_PUBLIC_SITE_URL ?? ""}`;
  const now = Date.now();
  if (cached && cached.key === key && now - cached.at < (options.ttlMs ?? TTL_MS)) return cached.promise;
  const promise = build(today, liveSwitch());
  cached = { key, at: now, promise };
  promise.catch(() => {
    if (cached?.promise === promise) cached = null; // never cache a failure
  });
  return promise;
}

export const resetPublicIndexCache = () => {
  cached = null;
};
