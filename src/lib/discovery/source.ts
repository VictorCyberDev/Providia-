import { createHash } from "node:crypto";
import { GUIDES } from "@/content/guides";
import { DEMO_TODAY, getOpportunities, type Opportunity } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import { loadCourses, loadPaths } from "@/lib/learn/catalog";
import { buildEntityIndex, type DiscoverySource, type EntityIndex } from "./entities";
import { liveSwitch, type LiveSwitch } from "./flags";

/**
 * Server-only: gathers the real catalogues into a DiscoverySource. Courses and paths come from content/ on disk; a
 * missing or invalid authored file is skipped by the catalogue loader and so never becomes a public entity.
 * Memoised per server instance (the catalogues only change on deploy).
 *
 * This is the SYNCHRONOUS index that the entity pages use (course, lesson, path, career, skill, competency, programme, guide). It carries
 * no newsroom items, editions or hub pages (those need the database) and applies no page verdicts; the async index used by
 * sitemaps, feeds, the API and IndexNow is `getPublicIndex()` in ./public-index.ts.
 */
let cached: { key: string; index: EntityIndex } | null = null;

/** Opaque fingerprint of authored content, so a machine (and IndexNow) can tell that a page's text changed even when no review date moved. */
const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

export function loadDiscoverySource(today: string = DEMO_TODAY, opportunities: Opportunity[] = getOpportunities()): DiscoverySource {
  let courses: DiscoverySource["courses"] = [];
  let paths: DiscoverySource["paths"] = [];
  try {
    courses = loadCourses().map((c) => ({
      slug: c.slug, version: c.version, title: c.title, summary: c.summary, school: c.school, cluster: c.cluster, level: c.level,
      estimatedHours: c.estimatedHours, moduleCount: c.modules.length, lessonCount: c.modules.reduce((n, m) => n + m.lessons.length, 0),
      skills: c.skills, roles: c.roles, lastReviewed: c.lastReviewed, prerequisites: c.prerequisites,
      // Thin projection: ids, titles and minutes only. Lesson bodies are never copied into the index.
      lessons: c.modules.flatMap((m, moduleIndex) => m.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, moduleTitle: m.title, moduleIndex, fingerprint: fingerprint(l) }))).map((l, indexInCourse) => ({ ...l, indexInCourse })),
      fingerprint: fingerprint(c),
    }));
    paths = loadPaths();
  } catch {
    // content/ unreadable in this runtime: expose no curriculum entities rather than partial ones.
  }
  return { today, opportunities, guides: GUIDES, frameworks: FRAMEWORKS, courses, paths };
}

export function getEntityIndex(options: { today?: string; isLive?: LiveSwitch } = {}): EntityIndex {
  const today = options.today ?? DEMO_TODAY;
  const key = `${today}|${process.env.DISCOVERY_ENTITIES ?? ""}|${process.env.NEXT_PUBLIC_SITE_URL ?? ""}`;
  if (!options.isLive && cached?.key === key) return cached.index;
  const index = buildEntityIndex(loadDiscoverySource(today), { isLive: options.isLive ?? liveSwitch() });
  if (!options.isLive) cached = { key, index };
  return index;
}
