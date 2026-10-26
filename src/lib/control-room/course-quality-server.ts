import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { auditCourses, type AuditReport, type MatrixEntry } from "@/domain/learn/course";
import { collectRegistry } from "@/domain/career/registry";
import type { CourseMeta, CourseQualityInput } from "./course-quality";

/**
 * Server only. Reads the authored curriculum from content/courses, runs the same quality gate as `npm run audit:courses`
 * (auditCourses with the skill and role registries) and returns the report. Content only changes on deploy, so the result is
 * memoised for the life of the server instance. Never import from a client component.
 */
let memo: { at: number; value: CourseQualityInput } | null = null;
const TTL_MS = 30 * 60_000;
/** Above this many valid lessons the quadratic cross-course duplicate check is not run in a request. */
export const CROSS_COURSE_LESSON_LIMIT = 2_500;

/** Pure: combines single-course audits into one report (no cross-course problems). */
export function mergeReports(per: AuditReport[], matrix: Array<{ slug: string }>): AuditReport {
  const counts = { ...per[0]?.counts } as AuditReport["counts"];
  for (const key of Object.keys(counts) as Array<keyof AuditReport["counts"]>) counts[key] = per.reduce((s, r) => s + r.counts[key], 0);
  const results = per.flatMap((r) => r.results);
  const authored = per.flatMap((r) => r.authoredSlugs);
  return {
    counts,
    matrixTotal: matrix.length,
    authoredSlugs: authored,
    missingSlugs: matrix.map((m) => m.slug).filter((slug) => !authored.includes(slug)),
    results,
    crossCourseProblems: [],
    passing: results.filter((r) => r.ok).length,
  };
}

export function loadCourseQuality(root = process.cwd()): CourseQualityInput {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  const dir = join(root, "content/courses");
  const matrixFile = join(dir, "_matrix/matrix.json");
  if (!existsSync(matrixFile)) throw new Error("content/courses/_matrix/matrix.json is not available in this runtime");
  const matrix = JSON.parse(readFileSync(matrixFile, "utf8")) as MatrixEntry[];
  const raw = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((file) => {
      try {
        return { file, data: JSON.parse(readFileSync(join(dir, file), "utf8")) as unknown };
      } catch {
        return { file, data: null };
      }
    });
  const reg = collectRegistry();
  const skills = reg.skillIds.size ? reg.skillIds : undefined;
  const roles = reg.roleIds.size ? reg.roleIds : undefined;
  // Per-course checks are linear and always run. The cross-course duplication check compares every lesson with every other
  // (quadratic), so above the lesson budget it is skipped here and reported as not checked; `npm run audit:courses` runs it.
  const per = raw.map((r) => auditCourses([r], matrix, skills, roles));
  const lessons = per.reduce((s, r) => s + r.counts.lessons, 0);
  const crossCourseChecked = lessons <= CROSS_COURSE_LESSON_LIMIT;
  const report: AuditReport = crossCourseChecked ? auditCourses(raw, matrix, skills, roles) : mergeReports(per, matrix);
  const courses: CourseMeta[] = [];
  for (const { data } of raw) {
    const c = data as Partial<CourseMeta> | null;
    if (c && typeof c.slug === "string" && typeof c.lastReviewed === "string" && (c.reviewVolatility === "low" || c.reviewVolatility === "medium" || c.reviewVolatility === "high")) {
      courses.push({ slug: c.slug, title: String(c.title ?? c.slug), version: String(c.version ?? ""), reviewVolatility: c.reviewVolatility, lastReviewed: c.lastReviewed });
    }
  }
  const value: CourseQualityInput = { report, crossCourseChecked, matrix: matrix.map((m) => ({ slug: m.slug, school: m.school, schoolName: m.schoolName })), courses };
  memo = { at: Date.now(), value };
  return value;
}
