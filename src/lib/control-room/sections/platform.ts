import { fmtAgo, fmtN, fmtWhen, makeTable, makeTile, num, obj, readMetric, sectionOf, str, type MetricResult, type SectionView, type SqlSection } from "../model";

export const PLATFORM_DEF = {
  id: "platform",
  title: "Platform health",
  summary: "Errors by release, pg_cron job freshness, and the last observable effect of each scheduled job.",
};
const FN = "control_room_platform()";

/** Expected gap between runs for the simple cron shapes Providia uses. null = not a shape we can judge. Pure. */
export function expectedIntervalMinutes(cron: string | null | undefined): number | null {
  if (!cron) return null;
  const f = cron.trim().split(/\s+/);
  if (f.length !== 5) return null;
  const [min, hour, dom, mon, dow] = f as [string, string, string, string, string];
  if (dom !== "*" || mon !== "*" || dow !== "*") return null;
  const everyN = (s: string) => /^\*\/(\d+)$/.exec(s)?.[1];
  if (hour === "*" && everyN(min)) return Number(everyN(min));
  if (hour === "*" && /^\d+$/.test(min)) return 60;
  if (everyN(hour) && /^\d+$/.test(min)) return Number(everyN(hour)) * 60;
  if (/^\d+$/.test(hour) && /^\d+$/.test(min)) return 1440;
  return null;
}

export type CronJudgement = "on schedule" | "late" | "no run recorded in 7 days" | "paused" | "cadence not judged";

/** A job is late when its last recorded start is more than 2.5 intervals before the as-of time. Pure. */
export function judgeCron(job: { schedule: string | null; active: boolean; lastStart: string | null }, asOf: string): CronJudgement {
  if (!job.active) return "paused";
  const every = expectedIntervalMinutes(job.schedule);
  if (every === null) return "cadence not judged";
  if (!job.lastStart) return every <= 7 * 1440 ? "no run recorded in 7 days" : "cadence not judged";
  const gap = (Date.parse(asOf) - Date.parse(job.lastStart)) / 60_000;
  return Number.isFinite(gap) && gap > every * 2.5 ? "late" : "on schedule";
}

const EFFECTS: Array<{ key: string; label: string; writes: string }> = [
  { key: "discover", label: "collector-discover", writes: "collected_posts.first_seen" },
  { key: "process", label: "collector-process", writes: "collected_posts.processed_at" },
  { key: "recheck", label: "collector-recheck", writes: "opportunity_source_snapshots.fetched_at" },
  { key: "growth", label: "growth runs", writes: "growth_runs.updated_at" },
  { key: "authority", label: "authority-compile", writes: "authority_compile_runs" },
  { key: "distribution", label: "distribution", writes: "growth_distribution_jobs.updated_at" },
  { key: "indexnow", label: "indexnow-submit", writes: "discovery_indexnow_submissions.submitted_at" },
];

export function buildPlatform(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const errors = m("errors_by_release");
  const errTile = makeTile(
    { id: "errors", label: "Runtime errors", definition: "Rows in error_events (server and client errors reported by the app) in the window. Messages, stacks, paths and user agents are not read.", window: "24 hours and 7 days before the as-of time", source: `error_events · ${FN}.errors_by_release`, confidence: "Exact count of reported errors; unreported failures are invisible. A release with no errors may simply have little traffic." },
    errors,
    asOf,
    (v) => { const e = obj(v); const d = num(e.total_24h) ?? 0; return { value: fmtN(d), detail: `in 24 h · ${fmtN(num(e.total_7d) ?? 0)} in 7 d`, tone: d > 0 ? "attention" : "neutral" }; },
  );
  const errTable = makeTable(
    { id: "errors-by-release", caption: "Errors by release (last 7 days)", columns: ["Release (git sha or deployment)", "Errors", "Distinct errors", "Last seen"], empty: "No errors reported in the last 7 days.", note: "Top 10 releases. Source: control_room_platform().errors_by_release.releases." },
    errors,
    (v) => (Array.isArray(obj(v).releases) ? (obj(v).releases as unknown[]) : []).map((r) => { const x = obj(r); return [String(x.release ?? "unknown"), fmtN(num(x.errors_7d) ?? 0), fmtN(num(x.distinct_errors) ?? 0), fmtAgo(str(x.last_seen), asOf)]; }),
  );

  const cron = m("cron_scheduler") as MetricResult<unknown>;
  const cronJobs = cron.state === "ok" ? (Array.isArray(cron.value) ? cron.value : []).map((r) => {
    const x = obj(r);
    const job = { name: String(x.job ?? "unnamed"), schedule: str(x.schedule), active: x.active !== false, lastStart: str(x.last_start), lastStatus: str(x.last_status) };
    return { ...job, judgement: judgeCron(job, asOf) };
  }) : [];
  const judged = cronJobs.filter((j) => j.judgement === "on schedule" || j.judgement === "late" || j.judgement === "no run recorded in 7 days");
  const onSchedule = judged.filter((j) => j.judgement === "on schedule").length;
  const lateCount = judged.length - onSchedule;
  const unjudged = cronJobs.length - judged.length;
  const cronTile = makeTile(
    { id: "cron", label: "Scheduled jobs (pg_cron)", definition: "Jobs in cron.job with the start of their latest run in cron.job_run_details. A run recorded as succeeded means the scheduler made the HTTP call, not that the job's work succeeded.", window: "Latest run within 7 days", source: `cron.job, cron.job_run_details · ${FN}.cron_scheduler`, confidence: "Readable only when the service role can read the cron schema; otherwise this tile says so instead of guessing. Late = more than 2.5 schedule intervals since the last start." },
    cron,
    asOf,
    () => ({ value: cronJobs.length ? `${fmtN(onSchedule)} of ${fmtN(judged.length)} on schedule` : "no jobs", detail: `${lateCount ? `${fmtN(lateCount)} late or without a recent run` : "every judged job ran within its expected interval"}${unjudged ? ` · ${fmtN(unjudged)} paused or not judged` : ""}`, tone: lateCount ? "attention" : "neutral" }),
  );
  const cronTable = makeTable(
    { id: "cron-jobs", caption: "pg_cron jobs", columns: ["Job", "Schedule", "Last start", "Scheduler status", "Judgement"], empty: "cron.job lists no jobs.", note: "Source: control_room_platform().cron_scheduler." },
    cron,
    () => cronJobs.map((j) => [j.name, j.schedule ?? "-", j.lastStart ? `${fmtAgo(j.lastStart, asOf)} (${fmtWhen(j.lastStart)})` : "none in 7 days", j.lastStatus ?? "-", j.judgement]),
  );

  const effects = obj(raw.metrics.effects);
  const effectTable = makeTable(
    { id: "job-effects", caption: "Last observable effect of each scheduled job", columns: ["Job", "Last recorded effect", "When", "Read from"], empty: "No job has written a row yet.", note: "A job that has nothing to do leaves no row, so an old time is not by itself a failure. Source: control_room_platform().effects." },
    { state: "ok", value: effects } as MetricResult<Record<string, unknown>>,
    (v) =>
      EFFECTS.map((e) => {
        const metric = readMetric({ as_of: asOf, metrics: v as Record<string, unknown> }, e.key);
        if (metric.state === "not_connected") return [e.label, "not connected", metric.missing.map((x) => x.replace("public.", "")).join(", ") + " not present", e.writes];
        if (metric.state === "unavailable") return [e.label, `unavailable: ${metric.reason}`, "-", e.writes];
        const at = str(obj(metric.value).last_effect_at);
        return [e.label, at ? fmtAgo(at, asOf) : "never recorded", at ? fmtWhen(at) : "-", e.writes];
      }),
  );

  return sectionOf(PLATFORM_DEF, asOf, [errTile, cronTile], [errTable, cronTable, effectTable]);
}
