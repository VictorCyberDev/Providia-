/**
 * M19 sensing: turns the read-only, k-anonymous aggregates from the growth_sense_* SQL functions into growth signals.
 * The SQL already suppresses cells under 5 users; this layer suppresses again (defence in depth, and for derived sub-counts such
 * as zero-result searchers), so no signal under k ever reaches growth_signals. No new personal data is read or stored.
 */
import { meetsK } from "@/domain/growth/kanon";
import { normaliseDemandObject, normaliseTerm } from "@/domain/growth/normalize";
import { call, type GrowthRpc } from "./db";
import { deriveIdempotencyKey } from "./canonical";

export interface SenseWindow {
  /** inclusive, YYYY-MM-DD */
  from: string;
  to: string;
}

export interface SignalInput {
  source_slug: string;
  kind: string;
  signal_key: string;
  occurred_on: string;
  window_days: number;
  market?: { country?: string; destination?: string; field?: string; audience?: string };
  dims: Record<string, unknown>;
  value: number;
  distinct_users?: number;
  user_derived?: boolean;
  run_id?: string;
}

const windowDays = (w: SenseWindow) => Math.max(1, Math.round((Date.parse(`${w.to}T00:00:00Z`) - Date.parse(`${w.from}T00:00:00Z`)) / 86_400_000) + 1);
const cc = (v: unknown) => (typeof v === "string" && /^[A-Za-z]{2}$/.test(v) ? v.toLowerCase() : undefined);
const clean = (v: unknown, max = 120) => String(v ?? "").slice(0, max);
const key = (kind: string, parts: unknown[], w: SenseWindow) => `${kind}:${parts.map((p) => clean(p, 80)).join(":")}:${w.from}:${w.to}`.slice(0, 300);

type Row = Record<string, unknown>;

export function signalsFromSearchTerms(rows: Row[], w: SenseWindow): SignalInput[] {
  const out: SignalInput[] = [];
  for (const r of rows) {
    const term = normaliseTerm(clean(r.term)).tokens.join(" ");
    if (!term) continue;
    const base = { source_slug: "internal.search_terms", occurred_on: w.to, window_days: windowDays(w), user_derived: true };
    if (meetsK(Number(r.searchers))) out.push({ ...base, kind: "search_volume", signal_key: key("search_volume", [term], w), dims: { term }, value: Number(r.searches), distinct_users: Number(r.searchers) });
    if (meetsK(Number(r.zeroResultSearchers))) out.push({ ...base, kind: "search_zero_result", signal_key: key("search_zero_result", [term], w), dims: { term }, value: Number(r.zeroResultSearches), distinct_users: Number(r.zeroResultSearchers) });
  }
  return out;
}

export function signalsFromEvents(rows: Row[], w: SenseWindow): SignalInput[] {
  return rows
    .filter((r) => meetsK(Number(r.visitors)) && /^[a-z0-9_]{1,40}$/.test(clean(r.name)))
    .map((r) => ({
      source_slug: "internal.analytics", kind: "event_count", signal_key: key("event_count", [r.name, r.country], w), occurred_on: w.to, window_days: windowDays(w),
      market: cc(r.country) ? { country: cc(r.country) } : undefined, dims: { name: clean(r.name), sessions: Number(r.sessions) || 0, events: Number(r.events) || 0 },
      value: Number(r.events) || Number(r.visitors), distinct_users: Number(r.visitors), user_derived: true,
    }));
}

export function signalsFromPages(rows: Row[], w: SenseWindow): SignalInput[] {
  return rows
    .filter((r) => meetsK(Number(r.visitors)))
    .map((r) => ({
      source_slug: "internal.analytics", kind: "page_views", signal_key: key("page_views", [r.path, r.country], w), occurred_on: w.to, window_days: windowDays(w),
      market: cc(r.country) ? { country: cc(r.country) } : undefined, dims: { path: clean(r.path, 200) }, value: Number(r.views), distinct_users: Number(r.visitors), user_derived: true,
    }));
}

export function signalsFromReferrers(rows: Row[], w: SenseWindow): SignalInput[] {
  return rows
    .filter((r) => meetsK(Number(r.visitors)))
    .map((r) => ({
      source_slug: "internal.analytics", kind: "referrer_visits", signal_key: key("referrer_visits", [r.referrer, r.utmSource, r.utmCampaign], w), occurred_on: w.to, window_days: windowDays(w),
      dims: { referrer: clean(r.referrer), utm_source: clean(r.utmSource, 60), utm_campaign: clean(r.utmCampaign, 60) }, value: Number(r.views), distinct_users: Number(r.visitors), user_derived: true,
    }));
}

/** user_state aggregates are a snapshot as of w.to (window 1 day). */
export function signalsFromUserState(agg: Row | null, w: SenseWindow): SignalInput[] {
  if (!agg) return [];
  const snap: Pick<SignalInput, "source_slug" | "occurred_on" | "window_days" | "user_derived"> = { source_slug: "internal.user_state", occurred_on: w.to, window_days: 1, user_derived: true };
  const out: SignalInput[] = [];
  for (const r of (agg.savedByOpportunity as Row[] | undefined) ?? [])
    if (meetsK(Number(r.users))) out.push({ ...snap, kind: "saved_opportunity", signal_key: `saved_opportunity:${clean(r.opportunityId, 100)}:${w.to}`, dims: { opportunity_id: clean(r.opportunityId, 100) }, value: Number(r.users), distinct_users: Number(r.users) });
  for (const r of (agg.applicationsByOpportunity as Row[] | undefined) ?? [])
    if (meetsK(Number(r.users))) out.push({ ...snap, kind: "application_opportunity", signal_key: `application_opportunity:${clean(r.opportunityId, 100)}:${w.to}`, dims: { opportunity_id: clean(r.opportunityId, 100) }, value: Number(r.users), distinct_users: Number(r.users) });
  for (const r of (agg.applicationsByStatus as Row[] | undefined) ?? [])
    if (meetsK(Number(r.users))) out.push({ ...snap, kind: "application_status", signal_key: `application_status:${clean(r.status, 30)}:${w.to}`, dims: { status: clean(r.status, 30) }, value: Number(r.applications), distinct_users: Number(r.users) });
  if (meetsK(Number(agg.usersWithReminders))) out.push({ ...snap, kind: "users_with_reminders", signal_key: `users_with_reminders:${w.to}`, dims: {}, value: Number(agg.usersWithReminders), distinct_users: Number(agg.usersWithReminders) });
  return out;
}

export function signalsFromReferrals(rows: Row[], w: SenseWindow): SignalInput[] {
  return rows
    .filter((r) => meetsK(Number(r.distinctReferrers)))
    .map((r) => ({
      source_slug: "internal.referrals", kind: "referral_funnel", signal_key: key("referral_funnel", [r.day, r.channel, r.status], w), occurred_on: String(r.day).slice(0, 10), window_days: 1,
      dims: { channel: clean(r.channel, 40), status: clean(r.status, 20) }, value: Number(r.referrals), distinct_users: Number(r.distinctReferrers), user_derived: true,
    }));
}

/** null means the learner evidence ledger does not exist in this database: reported as unavailable, never as zero activity. */
export function signalsFromLearning(rows: Row[] | null, w: SenseWindow): SignalInput[] {
  if (!rows) return [];
  return rows
    .filter((r) => meetsK(Number(r.learners)) && /^[a-z]{2,12}$/.test(clean(r.school, 12)))
    .map((r) => ({
      source_slug: "internal.learning", kind: "learning_activity", signal_key: key("learning_activity", [r.school, r.kind], w), occurred_on: w.to, window_days: windowDays(w),
      dims: { school: clean(r.school, 12), evidence_kind: clean(r.kind, 40) }, value: Number(r.records), distinct_users: Number(r.learners), user_derived: true,
    }));
}

export interface SenseReport {
  window: SenseWindow;
  available: Record<string, boolean>;
  recorded: number;
  alreadyKnown: number;
  suppressed: number;
  skippedSources: string[];
  demandObjects: number;
  observations: number;
}

async function record(rpc: GrowthRpc, s: SignalInput): Promise<{ signalId?: string; created?: boolean; suppressed?: boolean }> {
  const body = { ...s, market: s.market && Object.keys(s.market).length ? s.market : undefined };
  return call(rpc, "growth_api_record_signal", { p_key: deriveIdempotencyKey("sig", body), p: JSON.parse(JSON.stringify(body)) });
}

const METRIC_OF: Record<string, { metric: string; stage?: "evaluate" | "apply" }> = {
  search_volume: { metric: "searches" },
  search_zero_result: { metric: "zero_results" },
  saved_opportunity: { metric: "saves", stage: "evaluate" },
  application_opportunity: { metric: "applications", stage: "apply" },
};

/** Ingest the internal sources for one window. Idempotent: re-running the same window records nothing twice. */
export async function runSense(rpc: GrowthRpc, w: SenseWindow, runId?: string): Promise<SenseReport> {
  const available = await call<Record<string, boolean>>(rpc, "growth_sense_available", {});
  const args = { p_from: w.from, p_to: w.to };
  const skipped: string[] = [];
  const signals: SignalInput[] = [];
  const pull = async (name: string, fn: string, a: Record<string, unknown>, map: (rows: Row[]) => SignalInput[]) => {
    if (!available[name]) return void (skipped.includes(name) || skipped.push(name));
    signals.push(...map(((await call<Row[] | null>(rpc, fn, a)) ?? []) as Row[]));
  };
  await pull("growth_search_terms", "growth_sense_search_terms", args, (r) => signalsFromSearchTerms(r, w));
  await pull("analytics_events", "growth_sense_events", args, (r) => signalsFromEvents(r, w));
  await pull("analytics_events", "growth_sense_pages", args, (r) => signalsFromPages(r, w));
  await pull("analytics_events", "growth_sense_referrers", args, (r) => signalsFromReferrers(r, w));
  if (available.user_state) signals.push(...signalsFromUserState(await call<Row>(rpc, "growth_sense_user_state", {}), w));
  else skipped.push("user_state");
  await pull("referrals", "growth_sense_referrals", args, (r) => signalsFromReferrals(r, w));
  if (available.learner_evidence) signals.push(...signalsFromLearning(await call<Row[] | null>(rpc, "growth_sense_learning", args), w));
  else skipped.push("learner_evidence");

  let recorded = 0, known = 0, suppressed = 0, demandObjects = 0, observations = 0;
  for (const sig of signals) {
    const res = await record(rpc, { ...sig, run_id: runId });
    if (res.suppressed) suppressed++;
    else if (res.created) recorded++;
    else known++;
    // Demand objects: only from signals that describe a question or an opportunity, linked to the signal that evidences them.
    const m = METRIC_OF[sig.kind];
    if (m && res.signalId && !res.suppressed) {
      const text = sig.kind === "search_volume" || sig.kind === "search_zero_result" ? String(sig.dims.term) : String(sig.dims.opportunity_id).replace(/[-_]+/g, " ");
      const entity = sig.dims.opportunity_id ? { type: "opportunity" as const, id: String(sig.dims.opportunity_id) } : null;
      const d = normaliseDemandObject({ text, relatedEntity: entity, stage: m.stage ?? null });
      if (d) {
        const o = await call<{ demandObjectId: string; created: boolean }>(rpc, "growth_api_upsert_demand_object", { p_key: deriveIdempotencyKey("do", d), p: d });
        if (o.created) demandObjects++;
        const ob = { demand_object_id: o.demandObjectId, signal_id: res.signalId, obs_key: `sig:${res.signalId}`, metric: m.metric, value: sig.value, observed_on: sig.occurred_on };
        const r = await call<{ created?: boolean }>(rpc, "growth_api_record_observation", { p_key: deriveIdempotencyKey("ob", ob), p: ob });
        if (r.created) observations++;
      }
    }
  }
  return { window: w, available, recorded, alreadyKnown: known, suppressed, skippedSources: skipped, demandObjects, observations };
}
