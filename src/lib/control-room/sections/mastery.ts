import { breakdownTable, fmtHours, fmtN, fmtPct, K_FLOOR, kScalar, makeTable, makeTile, num, obj, readMetric, scalarText, sectionOf, type SectionView, type SqlSection } from "../model";

export const MASTERY_DEF = {
  id: "mastery",
  title: "Mastery",
  summary: "Proof-of-work submissions, the human review queue, acceptance by deciding authority and simulation runs. Decisions are made by deterministic rubric checks or a human reviewer; AI only proposes.",
};
const FN = "control_room_mastery()";

export function buildMastery(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const queue = makeTile(
    { id: "review-queue", label: "Reviewer queue", definition: "Submissions whose latest decision is pending_review, with the age of the oldest.", window: "Current state", source: `mastery_review_queue · ${FN}.review_queue`, confidence: `User-derived: a queue shorter than ${K_FLOOR} shows no depth and no age, because the age of a single submission is identifying.` },
    m("review_queue"),
    asOf,
    (v) => {
      const q = obj(v);
      const depth = kScalar(q.depth);
      const age = num(q.oldest_age_hours);
      return { value: scalarText(depth), detail: `oldest ${age === null ? (depth.suppressed ? "withheld" : "n/a") : fmtHours(age)} · ${scalarText(kScalar(q.older_than_2d))} older than 2 d · ${scalarText(kScalar(q.older_than_7d))} older than 7 d`, tone: (num(q.older_than_7d) ?? 0) > 0 ? "attention" : "neutral" };
    },
  );
  const sims = makeTile(
    { id: "simulations", label: "Simulation runs", definition: "Simulation runs started and submitted.", window: "All time; started in the last 30 days in detail", source: `mastery_simulation_runs · ${FN}.simulation_runs`, confidence: "User-derived counts under the floor." },
    m("simulation_runs"),
    asOf,
    (v) => { const s = obj(v); return { value: scalarText(kScalar(s.started_total)), detail: `${scalarText(kScalar(s.submitted_total))} submitted · ${scalarText(kScalar(s.started_30d))} started in 30 d` }; },
  );
  const attempts = makeTile(
    { id: "mastery-assessments", label: "Mastery assessment pass rate", definition: "Passed share of mastery assessment attempts. Published only with at least 5 attempts in the window.", window: "30 days", source: `mastery_assessment_attempts · ${FN}.assessment_attempts`, confidence: `Below ${K_FLOOR} attempts the rate is withheld, not shown as 0%.` },
    m("assessment_attempts"),
    asOf,
    (v) => { const a = obj(v); const rate = num(a.pass_rate_30d_pct); return { value: rate === null ? `withheld (fewer than ${K_FLOOR} attempts)` : fmtPct(rate), detail: `${scalarText(kScalar(a.attempts_30d))} attempts in 30 d` }; },
  );

  const accept = makeTable(
    { id: "acceptance", caption: "Acceptance rate by deciding authority", columns: ["Authority", "Decided", "Accepted", "Acceptance rate"], empty: `No authority has ${K_FLOOR} or more decided submissions yet.`, note: "Decided = accepted, needs revision or rejected. rubric = deterministic checks; reviewer = a human. Source: control_room_mastery().acceptance_by_authority." },
    m("acceptance_by_authority"),
    (v) => (Array.isArray(v) ? v : []).map(obj).filter((x) => (num(x.decided) ?? 0) >= K_FLOOR).map((x) => { return [String(x.label ?? ""), fmtN(num(x.decided) ?? 0), fmtN(num(x.accepted) ?? 0), fmtPct(num(x.acceptance_rate_pct))]; }),
  );
  const hidden = readMetric(raw, "acceptance_hidden");
  if (hidden.state === "ok" && (num(obj(hidden.value).authorities_below_floor) ?? 0) > 0) accept.note = `${accept.note ?? ""} An authority with fewer than ${K_FLOOR} decisions is not shown.`.trim();

  return sectionOf(
    MASTERY_DEF,
    asOf,
    [queue, sims, attempts],
    [
      breakdownTable({ id: "submissions-status", caption: "Submissions by status (latest decision)", labelHeader: "Status", countHeader: "Submissions", empty: "No submissions recorded.", note: "Status is the outcome of each submission's latest decision; a submission without one is \"no decision yet\". Source: control_room_mastery().submissions_by_status." }, m("submissions_by_status")),
      accept,
    ],
  );
}
