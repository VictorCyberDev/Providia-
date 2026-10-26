import { buildCourseQuality, type CourseQualityInput } from "../course-quality";
import { breakdownTable, fmtN, fmtPct, fmtAgo, K_FLOOR, kScalar, makeTile, num, obj, readMetric, scalarText, sectionOf, str, type SectionView, type SqlSection } from "../model";

export const LEARNING_DEF = {
  id: "learning",
  title: "Learning",
  summary: "Course quality-gate status from the authored content, then enrolments, completions, assessments, certificates and abandonment from the database (user-derived figures use the 5-person floor).",
};
const FN = "control_room_learning()";
const SQL_KEYS = ["registered_versions", "enrollments_by_course", "enrollment_totals", "lesson_completions", "assessments", "completions_certificates", "abandonment"];

/** A section whose SQL read model failed: every metric becomes `unavailable` with the reason, so the content-derived tiles still render. */
export const failedSql = (asOf: string, reason: string, keys: string[]): SqlSection => ({ as_of: asOf, metrics: Object.fromEntries(keys.map((k) => [k, { state: "unavailable", reason }])) });

export function buildLearning(raw: SqlSection | null, sqlError: string | null, quality: CourseQualityInput | { error: string }, nowIso: string): SectionView {
  const sql = raw ?? failedSql(nowIso, sqlError ?? "read model unavailable", SQL_KEYS);
  const asOf = sql.as_of;
  const m = (k: string) => readMetric(sql, k);
  const cq = buildCourseQuality(quality, asOf);

  const registered = makeTile(
    { id: "registered", label: "Registered course versions", definition: "Course versions registered in the database (a version is registered when a learner first enrols or the catalogue is synced).", window: "Current state", source: `learn_course_versions · ${FN}.registered_versions`, confidence: "Exact. This is the database's view; the authored files above are the source of truth for what exists." },
    m("registered_versions"),
    asOf,
    (v) => ({ value: fmtN(num(obj(v).course_versions) ?? 0), detail: `${fmtN(num(obj(v).courses) ?? 0)} courses · latest registration ${fmtAgo(str(obj(v).latest_registered_at), asOf)}` }),
  );
  const enrol = makeTile(
    { id: "enrollments", label: "Learners enrolled", definition: "Distinct learners with at least one enrolment, and enrolments created in the window.", window: "All time; new enrolments in the last 30 days", source: `learn_enrollments · ${FN}.enrollment_totals`, confidence: `User-derived: any figure between 1 and ${K_FLOOR - 1} is shown as "fewer than ${K_FLOOR}".` },
    m("enrollment_totals"),
    asOf,
    (v) => { const l = kScalar(obj(v).learners); const t = kScalar(obj(v).enrollments_total); const w = kScalar(obj(v).enrollments_30d); return { value: scalarText(l), detail: `${scalarText(t)} enrolments · ${scalarText(w)} in 30 d` }; },
  );
  const lessons = makeTile(
    { id: "lessons", label: "Lessons passed", definition: "Lesson checkpoints passed (a lesson counts once per learner).", window: "All time; first passes in the last 30 days", source: `learn_lesson_progress · ${FN}.lesson_completions`, confidence: "User-derived counts under the floor." },
    m("lesson_completions"),
    asOf,
    (v) => ({ value: scalarText(kScalar(obj(v).passed_total)), detail: `${scalarText(kScalar(obj(v).passed_30d))} in 30 d` }),
  );
  const assess = makeTile(
    { id: "assessments", label: "Assessment pass rate", definition: "Graded assessment attempts that passed, as a share of graded attempts. Published only when at least 5 graded attempts exist in the window; a pass is decided by deterministic scoring, never by AI.", window: "30 days (90-day figure in detail)", source: `learn_assessment_attempts · ${FN}.assessments`, confidence: `Below ${K_FLOOR} graded attempts the rate is withheld, not shown as 0%.` },
    m("assessments"),
    asOf,
    (v) => {
      const w = (Array.isArray(obj(v).windows) ? (obj(v).windows as unknown[]) : []).map(obj);
      const d30 = w.find((x) => num(x.days) === 30);
      const d90 = w.find((x) => num(x.days) === 90);
      const rate = (x?: Record<string, unknown>) => (x && num(x.pass_rate_pct) !== null ? fmtPct(num(x.pass_rate_pct)) : `withheld (fewer than ${K_FLOOR} graded)`);
      return { value: rate(d30), detail: `${scalarText(kScalar(d30?.submitted))} graded in 30 d · 90 d: ${rate(d90)} · ${scalarText(kScalar(obj(v).in_progress))} open now` };
    },
  );
  const cert = makeTile(
    { id: "certificates", label: "Completions and certificates", definition: "Course completions, certificates issued and valid, and certificates revoked.", window: "All time; last 30 days in detail", source: `learn_course_completions, learn_course_certificates · ${FN}.completions_certificates`, confidence: "User-derived counts under the floor. Certificates are issued and revoked only by deterministic server rules." },
    m("completions_certificates"),
    asOf,
    (v) => { const c = obj(v); return { value: scalarText(kScalar(c.completions_total)), detail: `${scalarText(kScalar(c.completions_30d))} completions in 30 d · ${scalarText(kScalar(c.certificates_valid))} valid certificates · ${scalarText(kScalar(c.certificates_issued_30d))} issued in 30 d · ${scalarText(kScalar(c.certificates_revoked))} revoked` }; },
  );
  const aband = makeTile(
    { id: "abandonment", label: "Abandonment", definition: "Enrolments with no completion for that course whose last activity (lesson seen, session or enrolment) is older than 14 days.", window: "14 days of inactivity", source: `learn_enrollments, learn_learning_sessions, learn_course_completions · ${FN}.abandonment`, confidence: "An approximation: a learner studying offline or outside Providia looks inactive. Under the floor the count is withheld." },
    m("abandonment"),
    asOf,
    (v) => { const a = obj(v); return { value: scalarText(kScalar(a.inactive_14d)), detail: `of ${scalarText(kScalar(a.open_enrollments))} enrolments not yet completed` }; },
  );

  const byCourse = breakdownTable(
    { id: "enrollments-by-course", caption: "Learners enrolled by course", labelHeader: "Course", countHeader: "Learners", empty: "No enrolments recorded.", labelOf: (l) => l, note: "Courses with fewer than 5 learners are not named. Source: control_room_learning().enrollments_by_course." },
    m("enrollments_by_course"),
  );

  return sectionOf(LEARNING_DEF, asOf, [...cq.tiles, registered, enrol, lessons, assess, cert, aband], [...cq.tables, byCourse]);
}
