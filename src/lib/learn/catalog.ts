import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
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
  if (!matrixCache) {
    const historical = JSON.parse(readFileSync(join(root(), "content/courses/_matrix/matrix.json"), "utf8")) as MatrixEntry[];
    const approved = [...approvedShortCourses().values()].map(({ n, slug, title, school, schoolName, cluster }) =>
      ({ n, slug, title, school, schoolName, cluster }));
    matrixCache = [...historical, ...approved];
  }
  return matrixCache;
}

/**
 * A valid short-course JSON file is not permission to publish it.
 * Only founder/editorial-approved exact content hashes in the separate release
 * manifest enter public catalogue and learner scoring. Full courses unchanged.
 */
type ShortApproval = MatrixEntry & {
  version: string;
  contentHash: string;
  approved: true;
  reviewedAt: string;
};
function approvedShortCourses(): Map<string, ShortApproval> {
  const path = join(root(), "content/courses/_matrix/short-v1-approved.json");
  if (!existsSync(path)) return new Map();
  const rows: unknown = JSON.parse(readFileSync(path, "utf8"));
  const result = new Map<string, ShortApproval>();
  if (!Array.isArray(rows)) return result;
  for (const item of rows) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<ShortApproval>;
    if (row.approved !== true || !row.slug || !row.version
        || !Number.isInteger(row.n) || typeof row.title !== "string"
        || typeof row.school !== "string" || typeof row.cluster !== "string"
        || typeof row.schoolName !== "string"
        || !/^[a-f0-9]{64}$/.test(row.contentHash ?? "")
        || !/^\d{4}-\d{2}-\d{2}$/.test(row.reviewedAt ?? "")) continue;
    result.set(row.slug, row as ShortApproval);
  }
  return result;
}

export function loadCourses(): AnyCourse[] {
  if (courseCache) return courseCache;
  const dir = join(root(), "content/courses");
  const out: AnyCourse[] = [];
  const shortApprovals = approvedShortCourses();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const raw = JSON.parse(readFileSync(join(dir, f), "utf8")) as unknown;
    const r = validateAnyCourse(raw);
    if (!r.success || f !== `${r.data.slug}.json`) continue;
    if ("format" in r.data && r.data.format === "short-v1") {
      const approval = shortApprovals.get(r.data.slug);
      const hash = createHash("sha256").update(JSON.stringify(r.data)).digest("hex");
      if (!approval || approval.version !== r.data.version || approval.contentHash !== hash) continue;
    }
    out.push(r.data);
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
