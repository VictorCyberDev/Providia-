import { counts, countsText, fmtAgo, fmtHours, fmtN, fmtPct, fmtWhen, label, makeTable, makeTile, num, obj, readMetric, sectionOf, str, type SectionView, type SqlSection } from "../model";

export const OPPORTUNITY_DEF = {
  id: "opportunity",
  title: "Opportunity intelligence",
  summary: "Discovery, processing and re-check activity, the candidate queue, why candidates are rejected, and how fresh the live cycles are.",
};

const FN = "control_room_opportunity()";

export function buildOpportunity(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const queue = makeTile(
    { id: "queue", label: "Candidate queue", definition: "Posts discovered but not yet confirmed on an official page (status queued), with the age of the oldest.", window: "Current state", source: `collected_posts · ${FN}.queue`, confidence: "Exact count of rows now. A stuck queue shows as a growing oldest age; an empty queue is a real zero." },
    m("queue"),
    asOf,
    (v) => {
      const q = obj(v);
      const depth = num(q.depth) ?? 0;
      const age = num(q.oldest_queued_age_hours);
      const errors = num(q.errors) ?? 0;
      return { value: fmtN(depth), detail: `${depth === 0 ? "nothing waiting" : `oldest waiting ${fmtHours(age)}`} · ${fmtN(errors)} in error`, tone: age !== null && age > 72 ? "attention" : errors > 0 ? "attention" : "neutral" };
    },
  );

  const runTile = (id: string, title: string, key: string, def: string, cadence: string): ReturnType<typeof makeTile> =>
    makeTile(
      { id, label: title, definition: def, window: "Latest row", source: `${key === "recheck_last_snapshot_at" ? "opportunity_source_snapshots" : "collected_posts"} · ${FN}.last_runs.${key}`, confidence: `Last time this stage changed data (${cadence}). A run that finds nothing leaves no row, so an old time is not proof the job failed. Cron run history is shown under Platform health.` },
      m("last_runs"),
      asOf,
      (v) => {
        const at = str(obj(v)[key]);
        return { value: at ? fmtAgo(at, asOf) : "never recorded", detail: at ? fmtWhen(at) : "no row has ever been written by this stage" };
      },
    );

  const funnel = m("funnel");
  const funnelTable = makeTable(
    { id: "funnel", caption: "Candidate outcomes by window (by processing time)", columns: ["Window", "Added", "Rejected", "Duplicate", "Error"], empty: "No processed candidates recorded.", note: "Definition: collected_posts rows with processed_at inside the window. Source: control_room_opportunity().funnel." },
    funnel,
    (v) => (Array.isArray(v) ? v : []).map((r) => { const x = obj(r); return [`${num(x.days)} d`, fmtN(num(x.added) ?? 0), fmtN(num(x.rejected) ?? 0), fmtN(num(x.duplicate) ?? 0), fmtN(num(x.error) ?? 0)]; }),
  );

  const reasonRows = (v: unknown) => (Array.isArray(v) ? v : []).map((r) => { const x = obj(r); return [label(String(x.status ?? "")), String(x.reason ?? ""), fmtN(num(x.n) ?? 0)]; });
  const reasons7 = makeTable({ id: "reasons-7d", caption: "Why candidates did not become listings: last 7 days", columns: ["Outcome", "Reason", "Count"], empty: "No rejected, duplicate or errored candidates in this window.", note: "Reasons are grouped after removing the parenthetical detail (HTTP status or kind). Top 15. Source: control_room_opportunity().reasons_7d." }, m("reasons_7d"), reasonRows);
  const reasons30 = makeTable({ id: "reasons-30d", caption: "Why candidates did not become listings: last 30 days", columns: ["Outcome", "Reason", "Count"], empty: "No rejected, duplicate or errored candidates in this window.", note: "Top 15. Source: control_room_opportunity().reasons_30d." }, m("reasons_30d"), reasonRows);

  const cycles = m("cycles");
  const cyclesTile = makeTile(
    { id: "cycles-live", label: "Live cycles", definition: "Canonical cycles with status live. \"Past deadline\" = still live although the recorded deadline date has passed.", window: "Current state", source: `opportunity_cycles · ${FN}.cycles`, confidence: "Exact. Past-deadline cycles are stale and waiting for the daily expiry job." },
    cycles,
    asOf,
    (v) => {
      const c = obj(v);
      const past = num(c.live_past_deadline) ?? 0;
      return { value: fmtN(num(c.live_total) ?? 0), detail: `${fmtN(num(c.live_open) ?? 0)} open · ${fmtN(past)} past deadline (stale) · ${fmtN(num(c.live_without_deadline) ?? 0)} without a deadline`, tone: past > 0 ? "attention" : "neutral" };
    },
  );
  const statusTile = makeTile(
    { id: "cycles-status", label: "Cycles by status", definition: "All canonical cycles grouped by status (live, closed, expired, rejected, archived, withdrawn).", window: "Current state", source: `opportunity_cycles · ${FN}.cycles.by_status`, confidence: "Exact." },
    cycles,
    asOf,
    (v) => { const c = counts(obj(v).by_status); const total = Object.values(c).reduce((s, n) => s + n, 0); return { value: fmtN(total), detail: countsText(c) || "no cycles" }; },
  );
  const listings = makeTile(
    { id: "listings", label: "Collector listings", definition: "Rows in the collector's own listing table by status; the public catalogue is built from these.", window: "Current state", source: `collected_opportunities · ${FN}.listings`, confidence: "Exact. Differences from canonical cycles are sync lag between the collector and the M2 domain." },
    m("listings"),
    asOf,
    (v) => { const c = counts(v); return { value: fmtN(Object.values(c).reduce((s, n) => s + n, 0)), detail: countsText(c) || "no listings" }; },
  );

  const coverage = makeTile(
    { id: "recheck-coverage", label: "Re-check coverage", definition: "Share of live, still-open cycles that have at least one recorded source snapshot in the window.", window: "7 and 30 days before the as-of time", source: `opportunity_cycles, opportunity_sources, opportunity_source_snapshots · ${FN}.recheck_coverage`, confidence: "Exact over cycles that have a registered source. Cycles with no registered source count as unchecked, which is the honest reading." },
    m("recheck_coverage"),
    asOf,
    (v) => {
      const c = obj(v);
      const live = num(c.live_cycles) ?? 0;
      if (live === 0) return { value: "no live cycles", detail: "nothing to cover" };
      const p7 = num(c.share_7d_pct);
      return { value: `${fmtPct(p7)} in 7 d`, detail: `${fmtN(num(c.checked_7d) ?? 0)} of ${fmtN(live)} checked in 7 d · ${fmtN(num(c.checked_30d) ?? 0)} (${fmtPct(num(c.share_30d_pct))}) in 30 d`, tone: p7 !== null && p7 < 50 ? "attention" : "neutral" };
    },
  );

  const dnf = makeTile(
    { id: "deadline-not-found", label: "Deadline not found on the page", definition: "Live cycles whose most recent source snapshot was readable but did not show the recorded deadline. Observed, not edited: nothing is changed automatically.", window: "Latest snapshot within 30 days", source: `opportunity_source_snapshots.structured_payload.deadlineFound · ${FN}.deadline_not_found`, confidence: "Observation of one fetch per cycle. The page may have moved the date to another section; treat as a prompt to review, not as evidence the deadline is wrong." },
    m("deadline_not_found"),
    asOf,
    (v) => {
      const d = obj(v);
      const n = num(d.deadline_not_found) ?? 0;
      return { value: fmtN(n), detail: `of ${fmtN(num(d.cycles_observed_30d) ?? 0)} cycles observed · ${fmtN(num(d.unreadable) ?? 0)} unreadable`, tone: n > 0 ? "attention" : "neutral" };
    },
  );

  const failed = m("failed_sources");
  const failedTile = makeTile(
    { id: "failed-sources", label: "Failed sources", definition: "Provenance sources marked unavailable, plus the source-health ledger by state.", window: "Current state", source: `opportunity_sources, source_health · ${FN}.failed_sources`, confidence: "Exact. Health moves to unavailable only after three consecutive failed observations." },
    failed,
    asOf,
    (v) => {
      const f = obj(v);
      const n = num(f.sources_unavailable) ?? 0;
      return { value: fmtN(n), detail: countsText(counts(f.health_states)) || "no health records yet", tone: n > 0 ? "attention" : "neutral" };
    },
  );
  const failedTable = makeTable(
    { id: "failed-sources-list", caption: "Sources with the most consecutive failures", columns: ["Cycle", "Host", "Health", "Consecutive failures", "Last failure", "HTTP"], empty: "No source is currently degraded or unavailable.", note: "Hosts only, never full URLs. Top 10. Source: control_room_opportunity().failed_sources.worst." },
    failed,
    (v) => (Array.isArray(obj(v).worst) ? (obj(v).worst as unknown[]) : []).map((r) => { const x = obj(r); return [String(x.cycle_id ?? "-"), String(x.host ?? "-"), label(String(x.health_state ?? "")), fmtN(num(x.consecutive_failures) ?? 0), fmtAgo(str(x.last_failure_at), asOf), String(num(x.last_http_status) ?? "-")]; }),
  );

  return sectionOf(
    OPPORTUNITY_DEF,
    asOf,
    [
      queue,
      runTile("last-discover", "Last discovery", "discover_last_new_post_at", "Most recent time discovery queued a new post.", "discover runs every 6 h"),
      runTile("last-process", "Last processing", "process_last_processed_at", "Most recent time a queued post was confirmed, rejected or marked duplicate.", "process runs every 10 min while the queue has work"),
      runTile("last-recheck", "Last re-check", "recheck_last_snapshot_at", "Most recent source snapshot written by the re-check job.", "recheck runs every 15 min"),
      cyclesTile,
      statusTile,
      listings,
      coverage,
      dnf,
      failedTile,
    ],
    [funnelTable, reasons7, reasons30, failedTable],
  );
}
