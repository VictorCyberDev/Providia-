import { GUIDES } from "@/content/guides";
import { DEMO_TODAY, getOpportunities } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import { loadCourses, loadPaths } from "@/lib/learn/catalog";
import { buildEntityIndex, type DiscoverySource, type EntityIndex } from "./entities";
import { liveSwitch, type LiveSwitch } from "./flags";

/**
 * Server-only: gathers the real catalogues into a DiscoverySource. Courses and paths come from content/ on disk; a
 * missing or invalid authored file is skipped by the catalogue loader and so never becomes a public entity.
 * Memoised per server instance (the catalogues only change on deploy).
 */
let cached: { key: string; index: EntityIndex } | null = null;

export function loadDiscoverySource(today: string = DEMO_TODAY): DiscoverySource {
  let courses: DiscoverySource["courses"] = [];
  let paths: DiscoverySource["paths"] = [];
  try {
    courses = loadCourses().map((c) => ({
      slug: c.slug, version: c.version, title: c.title, summary: c.summary, school: c.school, cluster: c.cluster, level: c.level,
      estimatedHours: c.estimatedHours, moduleCount: c.modules.length, lessonCount: c.modules.reduce((n, m) => n + m.lessons.length, 0),
      skills: c.skills, roles: c.roles, lastReviewed: c.lastReviewed, prerequisites: c.prerequisites,
    }));
    paths = loadPaths();
  } catch {
    // content/ unreadable in this runtime: expose no curriculum entities rather than partial ones.
  }
  return { today, opportunities: getOpportunities(), guides: GUIDES, frameworks: FRAMEWORKS, courses, paths };
}

export function getEntityIndex(options: { today?: string; isLive?: LiveSwitch } = {}): EntityIndex {
  const today = options.today ?? DEMO_TODAY;
  const key = `${today}|${process.env.DISCOVERY_ENTITIES ?? ""}|${process.env.NEXT_PUBLIC_SITE_URL ?? ""}`;
  if (!options.isLive && cached?.key === key) return cached.index;
  const index = buildEntityIndex(loadDiscoverySource(today), { isLive: options.isLive ?? liveSwitch() });
  if (!options.isLive) cached = { key, index };
  return index;
}
