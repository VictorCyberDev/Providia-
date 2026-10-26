import { breakdownTable, counts, countsText, fmtAgo, fmtN, fmtWhen, K_FLOOR, kBreakdown, makeTable, makeTile, num, obj, readMetric, sectionOf, str, type SectionView, type SqlSection } from "../model";

export const GROWTH_DEF = {
  id: "growth",
  title: "Growth and authority",
  summary: "Growth runs, ingested signals, what the demand model ranks first and why, recent decisions, newsroom editions, distribution jobs, referrals, partners, widget loads and running experiments.",
};
const FN = "control_room_growth()";

export type GuardrailView = { text: string; blocking: boolean };

/** Guardrail status of a running experiment from its latest recorded analysis only. No analysis means "no analysis recorded", never "clear". Pure. */
export function guardrailStatus(exp: Record<string, unknown>): GuardrailView {
  const defined = num(exp.guardrails_defined) ?? 0;
  const a = obj(exp.latest_analysis);
  if (!Object.keys(a).length) return { text: `no analysis recorded${defined ? ` (${defined} guardrail${defined === 1 ? "" : "s"} defined)` : " (no guardrails defined)"}`, blocking: false };
  const codes = Array.isArray(a.reason_codes) ? a.reason_codes.map(String).join(", ") : "";
  const when = str(a.taken_at);
  const kind = a.is_interim === true ? "interim" : "final";
  if (a.blocking === true) return { text: `blocking: ${codes || "reason not recorded"} (${kind} analysis ${when ? fmtWhen(when) : ""})`.trim(), blocking: true };
  return { text: `not blocking in the latest ${kind} analysis (${String(a.recommendation ?? "no recommendation")}, ${when ? fmtWhen(when) : "time unknown"})${defined ? "" : "; no guardrails defined"}`, blocking: false };
}

export function buildGrowth(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const runs = makeTile(
    { id: "growth-runs", label: "Growth runs", definition: "The most recent growth run and run outcomes in the window. A run is a sense, score or plan pass over the signals.", window: "Latest run; 30 days by status", source: `growth_runs · ${FN}.runs`, confidence: "Exact. A failed run shows as failed; no run in the window is shown as none, not as healthy." },
    m("runs"),
    asOf,
    (v) => {
      const last = obj(obj(v).last);
      const by = counts(obj(v).by_status_30d);
      if (!Object.keys(last).length) return { value: "no runs recorded", detail: "growth_runs is empty" };
      const status = String(last.status ?? "unknown");
      return { value: `${String(last.kind ?? "run")}: ${status}`, detail: `started ${fmtAgo(str(last.started_at), asOf)} · 30 d: ${countsText(by) || "none"}`, tone: status === "failed" ? "critical" : status === "running" || status === "paused" ? "attention" : "neutral" };
    },
  );
  const signals = makeTile(
    { id: "signals", label: "Signals ingested", definition: "Rows written to growth_signals (aggregated demand signals; user-derived ones carry their own distinct-user threshold upstream).", window: "7 and 30 days", source: `growth_signals · ${FN}.signals`, confidence: "Exact row counts. Zero in the window is a real zero." },
    m("signals"),
    asOf,
    (v) => { const s = obj(v); return { value: fmtN(num(s.ingested_7d) ?? 0), detail: `in 7 d · ${fmtN(num(s.ingested_30d) ?? 0)} in 30 d · latest ${fmtAgo(str(s.latest_at), asOf)} · ${countsText(counts(s.by_kind_30d)) || "no signals"}` }; },
  );
  const news = makeTile(
    { id: "newsroom", label: "Newsroom editions", definition: "Daily editions compiled, how many were \"no news\", and compile runs by status.", window: "30 days", source: `today_editions, authority_compile_runs · ${FN}.newsroom`, confidence: "Exact. A no-news edition is a valid, honest edition." },
    m("newsroom"),
    asOf,
    (v) => { const n = obj(v); const by = counts(n.compile_runs_by_status_30d); return { value: fmtN(num(n.editions_30d) ?? 0), detail: `${fmtN(num(n.no_news_30d) ?? 0)} no-news · last edition ${str(n.last_edition_date) ?? "never"} · compile runs: ${countsText(by) || "none"}`, tone: (by.failed ?? 0) > 0 ? "attention" : "neutral" }; },
  );
  const dist = makeTile(
    { id: "distribution", label: "Distribution jobs", definition: "Distribution jobs by state, including dead-letter (gave up after retries) and indeterminate (outcome unknown).", window: "Current state", source: `growth_distribution_jobs · ${FN}.distribution`, confidence: "Exact. Dead-letter and indeterminate jobs need an operator; nothing retries them silently." },
    m("distribution"),
    asOf,
    (v) => {
      const d = obj(v);
      const dead = num(d.dead_letter) ?? 0;
      const ind = num(d.indeterminate) ?? 0;
      return { value: `${fmtN(dead)} dead-letter`, detail: `${fmtN(ind)} indeterminate · oldest pending ${fmtAgo(str(d.oldest_pending_created_at), asOf)} · ${countsText(counts(d.by_state)) || "no jobs"}`, tone: dead + ind > 0 ? "attention" : "neutral" };
    },
  );
  const referral = m("referral_funnel") as ReturnType<typeof readMetric<Record<string, unknown>>>;
  const refTile = makeTile(
    { id: "referrals", label: "Referral activation funnel", definition: "Referral attributions by status (pending, held, activated, rejected). Activation requires the referred person's own behaviour; sign-up alone never counts.", window: "All time; funnel events 30 days", source: `referral_attributions, referral_funnel_events · ${FN}.referral_funnel`, confidence: `User-derived: statuses with fewer than ${K_FLOOR} people are hidden and no total is shown if any is hidden.` },
    referral,
    asOf,
    (v) => { const b = kBreakdown(obj(v).attributions_by_status); const act = b.rows.find((r) => r.label === "activated"); return { value: b.total === null ? "withheld" : fmtN(b.total), detail: `${act ? `${fmtN(act.n)} activated` : "activated: fewer than 5 or none"} · ${b.hiddenBuckets} small group${b.hiddenBuckets === 1 ? "" : "s"} hidden` }; },
  );
  const widgets = makeTile(
    { id: "widgets", label: "Widget loads", definition: "Embed widget loads from partner sites (daily counters; no visitor identity is stored).", window: "7 and 30 days", source: `widget_daily_counts · ${FN}.widgets`, confidence: "Counts loads, not people. Bots and prefetches may be included." },
    m("widgets"),
    asOf,
    (v) => { const w = obj(v); return { value: fmtN(num(w.loads_7d) ?? 0), detail: `in 7 d · ${fmtN(num(w.loads_30d) ?? 0)} in 30 d · ${countsText(counts(w.by_widget_30d)) || "no widget loads"}` }; },
  );
  const partners = makeTile(
    { id: "partners", label: "Partners and outreach", definition: "Partner organisations by state and outreach by state. Organisations, not users, so no floor applies.", window: "Current state", source: `growth_partners, growth_outreach · ${FN}.partners`, confidence: "Exact." },
    m("partners"),
    asOf,
    (v) => { const p = obj(v); const by = counts(p.by_status); return { value: fmtN(Object.values(by).reduce((s, n) => s + n, 0)), detail: `${countsText(by) || "no partners"} · outreach: ${countsText(counts(p.outreach_by_status)) || "none"}` }; },
  );
  const experiments = makeTile(
    { id: "experiments", label: "Experiments", definition: "Experiments by state. Guardrail status for running ones comes from each experiment's latest recorded analysis only.", window: "Current state", source: `growth_experiments, experiment_analyses · ${FN}.experiments`, confidence: "Exact. \"No analysis recorded\" means nobody can say whether guardrails hold; it is never shown as passing." },
    m("experiments"),
    asOf,
    (v) => {
      const running = Array.isArray(obj(v).running) ? (obj(v).running as unknown[]).map(obj) : [];
      const blocked = running.filter((r) => guardrailStatus(r).blocking).length;
      const unanalysed = running.filter((r) => !Object.keys(obj(r.latest_analysis)).length).length;
      return { value: `${fmtN(running.length)} running`, detail: `${fmtN(blocked)} blocking · ${fmtN(unanalysed)} with no analysis · ${countsText(counts(obj(v).by_status)) || "none defined"}`, tone: blocked > 0 ? "critical" : unanalysed > 0 ? "attention" : "neutral" };
    },
  );

  const demand = makeTable(
    { id: "demand-top", caption: "Top demand objects by priority", columns: ["Intent", "Audience", "Geography", "Stage", "Priority", "Why (score breakdown)", "Last observed"], empty: "No active demand objects.", note: "The score breakdown is the stored explanation behind each priority. Top 10. Source: control_room_growth().demand_top." },
    m("demand_top"),
    (v) => (Array.isArray(obj(v).top) ? (obj(v).top as unknown[]) : []).map((r) => { const x = obj(r); const bd = obj(x.score_breakdown); const why = Object.entries(bd).slice(0, 6).map(([k, val]) => `${k.replaceAll("_", " ")} ${typeof val === "number" ? Number(val.toFixed(2)) : JSON.stringify(val)}`).join("; "); return [String(x.intent ?? ""), String(x.audience ?? "-"), String(x.geography ?? "-"), String(x.lifecycle_stage ?? "-"), num(x.priority_score) === null ? "unscored" : String(Number(num(x.priority_score)!.toFixed(2))), why || "no breakdown recorded", fmtAgo(str(x.last_observed_at), asOf)]; }),
  );
  const decisions = makeTable(
    { id: "decisions", caption: "Recent growth decisions", columns: ["When", "Kind", "Subject", "Summary", "Outcome / evidence"], empty: "No decisions recorded.", note: "Every decision records evidence or says why there was none. Latest 10. Source: control_room_growth().decisions_recent." },
    m("decisions_recent"),
    (v) => (Array.isArray(obj(v).recent) ? (obj(v).recent as unknown[]) : []).map((r) => { const x = obj(r); return [fmtAgo(str(x.decided_at), asOf), String(x.kind ?? "").replaceAll("_", " "), String(x.subject_type ?? "").replaceAll("_", " "), String(x.summary ?? ""), String(x.outcome || x.no_evidence_reason || "none recorded")]; }),
  );
  const expTable = makeTable(
    { id: "running-experiments", caption: "Running experiments and guardrail status", columns: ["Experiment", "Surface", "Started", "Guardrail status"], empty: "No experiment is running.", note: "Source: control_room_growth().experiments.running." },
    m("experiments"),
    (v) => (Array.isArray(obj(v).running) ? (obj(v).running as unknown[]) : []).map((r) => { const x = obj(r); return [String(x.exp_key ?? ""), String(x.surface ?? "-"), fmtAgo(str(x.started_at), asOf), guardrailStatus(x).text]; }),
  );
  const states = makeTable(
    { id: "distribution-states", caption: "Distribution jobs by state", columns: ["State", "Jobs"], empty: "No distribution jobs.", note: "Source: control_room_growth().distribution.by_state." },
    m("distribution"),
    (v) => Object.entries(counts(obj(v).by_state)).sort(([, a], [, b]) => b - a).map(([k, n]) => [k.replaceAll("_", " "), fmtN(n)]),
  );
  const funnelEvents = breakdownTable({ id: "referral-events", caption: "Referral funnel events (30 days)", labelHeader: "Event", countHeader: "Events", empty: "No funnel events in the window.", note: "Source: control_room_growth().referral_funnel.events_30d_by_kind." }, referral, (v) => obj(v).events_30d_by_kind);
  const attributions = breakdownTable({ id: "referral-attributions", caption: "Referral attributions by status", labelHeader: "Status", countHeader: "Attributions", empty: "No attributions recorded.", note: "Source: control_room_growth().referral_funnel.attributions_by_status." }, referral, (v) => obj(v).attributions_by_status);
  const amb = breakdownTable({ id: "ambassadors", caption: "Campus ambassadors by state", labelHeader: "State", countHeader: "Ambassadors", empty: "No ambassadors recorded.", note: "Source: control_room_growth().ambassadors." }, m("ambassadors"));

  return sectionOf(GROWTH_DEF, asOf, [runs, signals, news, dist, refTile, widgets, partners, experiments], [demand, decisions, expTable, states, attributions, funnelEvents, amb]);
}
