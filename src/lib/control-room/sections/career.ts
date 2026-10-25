import { breakdownTable, fmtAgo, K_FLOOR, kBreakdown, kScalar, makeTile, obj, readMetric, scalarText, sectionOf, str, type SectionView, type SqlSection } from "../model";

export const CAREER_DEF = {
  id: "career",
  title: "Career",
  summary: "Goals, readiness, gaps and interview practice. Aggregates only, every breakdown under the 5-person floor. Readiness here is the engine's label from evidence; it is not a prediction of an outcome.",
};
const FN = "control_room_career()";

export function buildCareer(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);
  const floorNote = `User-derived: groups with fewer than ${K_FLOOR} people are hidden and no total is shown if any is hidden.`;

  const goals = m("goals_by_role");
  const goalsTile = makeTile(
    { id: "goals", label: "Active career goals", definition: "Non-archived career goals (a person may hold several).", window: "Current state", source: `career_goals · ${FN}.goals_by_role`, confidence: floorNote },
    goals,
    asOf,
    (v) => { const b = kBreakdown(v); return { value: b.total === null ? "withheld" : String(b.total), detail: b.total === null ? `${b.hiddenBuckets} role group${b.hiddenBuckets === 1 ? "" : "s"} below ${K_FLOOR}; see the table` : `${b.rows.length} role${b.rows.length === 1 ? "" : "s"}` }; },
  );
  const snaps = makeTile(
    { id: "snapshots", label: "Readiness snapshots", definition: "Stored snapshots of a goal's readiness (label, coverage, next best action). Computed from the evidence ledger; AI does not set them.", window: "All time; last 30 days in detail", source: `career_snapshots · ${FN}.snapshots`, confidence: "User-derived counts under the floor." },
    m("snapshots"),
    asOf,
    (v) => ({ value: scalarText(kScalar(obj(v).snapshots_total)), detail: `${scalarText(kScalar(obj(v).snapshots_30d))} in 30 d · latest ${fmtAgo(str(obj(v).latest_computed_at), asOf)}` }),
  );
  const noCourse = makeTile(
    { id: "no-course", label: "Gaps with no course available", definition: "Goals whose latest next best action is no_course: the engine found a skill gap and no authored course teaches it. A direct content-gap signal.", window: "Latest snapshot of each goal", source: `career_snapshots.nba_kind = 'no_course' · ${FN}.no_course`, confidence: floorNote },
    m("no_course"),
    asOf,
    (v) => { const n = kScalar(obj(v).goals); const b = kBreakdown(obj(v).by_skill); return { value: scalarText(n), detail: b.rows.length ? `top skill: ${b.rows[0]!.label} (${b.rows[0]!.n})` : "no skill has 5 or more goals waiting", tone: (n.n ?? 0) > 0 ? "attention" : "neutral" }; },
  );
  const practice = makeTile(
    { id: "interview", label: "Interview practice", definition: "Interview practice sessions started, and how many were completed. Scores are advisory feedback and never decide an outcome.", window: "30 days; all time in detail", source: `launch_interview_sessions · ${FN}.interview_practice`, confidence: "User-derived counts under the floor." },
    m("interview_practice"),
    asOf,
    (v) => { const i = obj(v); return { value: scalarText(kScalar(i.sessions_30d)), detail: `${scalarText(kScalar(i.completed_30d))} completed in 30 d · ${scalarText(kScalar(i.sessions_total))} all time` }; },
  );

  return sectionOf(
    CAREER_DEF,
    asOf,
    [goalsTile, snaps, noCourse, practice],
    [
      breakdownTable({ id: "goals-by-role", caption: "Active goals by role", labelHeader: "Role", countHeader: "Goals", empty: "No active goals.", labelOf: (l) => l, note: "Source: control_room_career().goals_by_role." }, goals),
      breakdownTable({ id: "readiness", caption: "Readiness label (latest snapshot per goal)", labelHeader: "Label", countHeader: "Goals", empty: "No snapshots yet.", labelOf: (l) => l, note: "Readiness, eligibility and verification are separate concepts: this is evidence coverage for a role only. Source: control_room_career().readiness_labels." }, m("readiness_labels")),
      breakdownTable({ id: "common-gaps", caption: "Most common next-best-action skills (gaps)", labelHeader: "Skill", countHeader: "Goals", empty: "No gap skill is shared by 5 or more goals.", labelOf: (l) => l, note: "The skill each goal's engine ranked first to close. Source: control_room_career().common_gaps." }, m("common_gaps")),
      breakdownTable({ id: "no-course-skills", caption: "Skills the engine wanted a course for, and none exists", labelHeader: "Skill", countHeader: "Goals", empty: "No skill with a missing course is shared by 5 or more goals.", labelOf: (l) => l, note: "Source: control_room_career().no_course.by_skill." }, m("no_course"), (v) => obj(v).by_skill),
      breakdownTable({ id: "interview-kinds", caption: "Interview practice by kind (30 days)", labelHeader: "Kind", countHeader: "Sessions", empty: "No practice sessions in the window.", note: "Source: control_room_career().interview_practice.by_kind_30d." }, m("interview_practice"), (v) => obj(v).by_kind_30d),
    ],
  );
}
