import type { AuditReport, MatrixEntry } from "@/domain/learn/course";
import { fmtN, makeTable, makeTile, type MetricResult, type TableView, type Tile } from "./model";

/**
 * Course quality-gate status and review staleness, from the authored content (not from the database).
 * Pure: the server loader (course-quality-server.ts) reads content/courses and runs auditCourses; this module only shapes it.
 */
export interface CourseMeta {
  slug: string;
  title: string;
  version: string;
  reviewVolatility: "low" | "medium" | "high";
  lastReviewed: string;
}

export interface CourseQualityInput {
  report: AuditReport;
  /** false when the quadratic cross-course duplicate check was skipped for size. Absent means it ran. */
  crossCourseChecked?: boolean;
  matrix: Array<Pick<MatrixEntry, "slug" | "school" | "schoolName">>;
  courses: CourseMeta[];
}

/** A course is overdue for review when lastReviewed is older than this many days for its volatility. A reporting policy, shown on the tile. */
export const REVIEW_MAX_AGE_DAYS = { high: 90, medium: 180, low: 365 } as const;

export interface StaleReview {
  slug: string;
  title: string;
  volatility: CourseMeta["reviewVolatility"];
  lastReviewed: string;
  ageDays: number;
  overdueDays: number;
}

/** Pure. `asOfIso` is the as-of time; dates compare at day resolution. */
export function staleReviews(courses: CourseMeta[], asOfIso: string): StaleReview[] {
  const asOf = Date.parse(asOfIso.slice(0, 10));
  const out: StaleReview[] = [];
  for (const c of courses) {
    const t = Date.parse(c.lastReviewed);
    if (!Number.isFinite(t) || !Number.isFinite(asOf)) continue;
    const age = Math.floor((asOf - t) / 86_400_000);
    const limit = REVIEW_MAX_AGE_DAYS[c.reviewVolatility];
    if (age > limit) out.push({ slug: c.slug, title: c.title, volatility: c.reviewVolatility, lastReviewed: c.lastReviewed, ageDays: age, overdueDays: age - limit });
  }
  return out.sort((a, b) => b.overdueDays - a.overdueDays || a.slug.localeCompare(b.slug));
}

const FAIL_ROW_CAP = 25;
const SRC = "content/courses + auditCourses() in src/domain/learn/course.ts (npm run audit:courses)";

export function buildCourseQuality(input: CourseQualityInput | { error: string }, asOf: string): { tiles: Tile[]; tables: TableView[] } {
  const metric: MetricResult<CourseQualityInput> = "error" in input ? { state: "unavailable", reason: input.error } : { state: "ok", value: input };
  const base = { window: "Current files on this deployment", source: SRC };

  const gate = makeTile(
    { id: "course-gate", label: "Course quality gate", definition: "Authored courses that pass every programmatic check (schema, matrix match, lesson depth, assessment coverage, rubric weights, placeholders, duplication). Failing courses are listed below with their problems.", ...base, confidence: "Deterministic and reproducible with the audit command. The gate checks structure and consistency, not whether the teaching is good." },
    metric,
    asOf,
    (v) => {
      const failing = v.report.results.filter((r) => !r.ok).length;
      const cross = v.report.crossCourseProblems.length;
      return { value: `${fmtN(v.report.passing)} of ${fmtN(v.report.results.length)} pass`, detail: `${fmtN(failing)} failing · ${v.crossCourseChecked === false ? "cross-course duplication not checked here (too many lessons for a request; run npm run audit:courses)" : `${fmtN(cross)} cross-course problem${cross === 1 ? "" : "s"}`}`, tone: failing + cross > 0 ? "critical" : "neutral" };
    },
  );
  const matrix = makeTile(
    { id: "course-matrix", label: "Authored vs curriculum matrix", definition: "Courses authored in content/courses against the planned curriculum matrix.", ...base, confidence: "Exact. Courses are being authored continuously, so this moves between deployments." },
    metric,
    asOf,
    (v) => ({ value: `${fmtN(v.report.authoredSlugs.length)} of ${fmtN(v.matrix.length)}`, detail: `${fmtN(v.report.missingSlugs.length)} planned courses not yet authored` }),
  );
  const stale = makeTile(
    { id: "course-stale", label: "Stale course reviews", definition: `Courses whose lastReviewed is older than the limit for their reviewVolatility (high ${REVIEW_MAX_AGE_DAYS.high} d, medium ${REVIEW_MAX_AGE_DAYS.medium} d, low ${REVIEW_MAX_AGE_DAYS.low} d).`, ...base, confidence: "Exact for the stated limits, which are a reporting policy. A course is not withdrawn automatically." },
    metric,
    asOf,
    (v) => { const s = staleReviews(v.courses, asOf); return { value: fmtN(s.length), detail: `of ${fmtN(v.courses.length)} valid courses`, tone: s.length > 0 ? "attention" : "neutral" }; },
  );

  const failTable = makeTable(
    { id: "course-failing", caption: "Courses failing the quality gate", columns: ["Course", "Problems"], empty: "Every authored course passes the quality gate.", note: `First ${FAIL_ROW_CAP} courses; up to three problems each. Run the audit for the full list.` },
    metric,
    (v) => v.report.results.filter((r) => !r.ok).slice(0, FAIL_ROW_CAP).map((r) => [r.slug, r.problems.slice(0, 3).join("; ") + (r.problems.length > 3 ? ` (+${r.problems.length - 3} more)` : "")]),
    (v) => { const n = v.report.results.filter((r) => !r.ok).length; return n > FAIL_ROW_CAP ? `${n - FAIL_ROW_CAP} further failing courses are not listed.` : undefined; },
  );
  const schoolTable = makeTable(
    { id: "course-schools", caption: "Authored courses by school", columns: ["School", "Planned", "Authored", "Passing"], empty: "No curriculum matrix.", note: "Source: curriculum matrix and audit report." },
    metric,
    (v) => {
      const passing = new Set(v.report.results.filter((r) => r.ok).map((r) => r.slug));
      const authored = new Set(v.report.authoredSlugs);
      const schools = new Map<string, { name: string; planned: number; authored: number; passing: number }>();
      for (const e of v.matrix) {
        const s = schools.get(e.school) ?? { name: e.schoolName, planned: 0, authored: 0, passing: 0 };
        s.planned++;
        if (authored.has(e.slug)) s.authored++;
        if (passing.has(e.slug)) s.passing++;
        schools.set(e.school, s);
      }
      return [...schools.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.name, fmtN(s.planned), fmtN(s.authored), fmtN(s.passing)]);
    },
  );
  const staleTable = makeTable(
    { id: "course-stale-list", caption: "Courses overdue for review", columns: ["Course", "Volatility", "Last reviewed", "Age (days)", "Overdue by (days)"], empty: "No course is past its review limit.", note: "Most overdue first, top 15." },
    metric,
    (v) => staleReviews(v.courses, asOf).slice(0, 15).map((s) => [s.slug, s.volatility, s.lastReviewed, fmtN(s.ageDays), fmtN(s.overdueDays)]),
  );
  return { tiles: [gate, matrix, stale], tables: [failTable, schoolTable, staleTable] };
}

