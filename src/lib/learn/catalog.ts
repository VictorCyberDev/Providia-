import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { validateAnyCourse, type Course, type AnyCourse, type MatrixEntry } from "@/domain/learn/course";
import { pathSchema, type LearningPath } from "@/domain/learn/path";

/**
 * Server-side access to the authored curriculum (content/courses, content/paths). Courses are versioned JSON files;
 * invalid files are skipped (the audit gate keeps them out of main) and never partially rendered.
 * Needs `outputFileTracingIncludes` for content/** in next.config.ts so the files ship with the server bundle.
 * Never import this from a client component: it would pull the whole curriculum into the browser.
 */
const root = () => process.cwd();
let courseCache: AnyCourse[] | null = null;
let pathCache: LearningPath[] | null = null;
let matrixCache: MatrixEntry[] | null = null;

export function loadMatrix(): MatrixEntry[] {
  return (matrixCache ??= JSON.parse(readFileSync(join(root(), "content/courses/_matrix/matrix.json"), "utf8")) as MatrixEntry[]);
}

export function loadCourses(): AnyCourse[] {
  if (courseCache) return courseCache;
  const dir = join(root(), "content/courses");
  const out: AnyCourse[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = validateAnyCourse(JSON.parse(readFileSync(join(dir, f), "utf8")));
    if (r.success && f === `${r.data.slug}.json`) out.push(r.data);
  }
  return (courseCache = out.sort((a, b) => a.slug.localeCompare(b.slug)));
}

export const getCourse = (slug: string): AnyCourse | undefined => loadCourses().find((c) => c.slug === slug);

export function loadPaths(): LearningPath[] {
  if (pathCache) return pathCache;
  const dir = join(root(), "content/paths");
  if (!existsSync(dir)) return (pathCache = []);
  const out: LearningPath[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const r = pathSchema.safeParse(JSON.parse(readFileSync(join(dir, f), "utf8")));
    if (r.success && f === `${r.data.id}.json`) out.push(r.data);
  }
  return (pathCache = out.sort((a, b) => a.id.localeCompare(b.id)));
}

export const getPath = (id: string): LearningPath | undefined => loadPaths().find((p) => p.id === id);

/** Thin card projection: what a catalogue page or a sitemap needs, without lesson bodies. */
export interface CourseSummary {
  slug: string; version: string; title: string; summary: string; school: Course["school"]; cluster: string; level: Course["level"];
  estimatedHours: number; moduleCount: number; lessonCount: number; skills: Course["skills"]; roles: string[]; lastReviewed: string;
}
export const summarize = (c: Course): CourseSummary => ({
  slug: c.slug, version: c.version, title: c.title, summary: c.summary, school: c.school, cluster: c.cluster, level: c.level,
  estimatedHours: c.estimatedHours, moduleCount: c.modules.length, lessonCount: c.modules.reduce((n, m) => n + m.lessons.length, 0),
  skills: c.skills, roles: c.roles, lastReviewed: c.lastReviewed,
});
export const courseSummaries = (): CourseSummary[] => loadCourses().map(summarize);
