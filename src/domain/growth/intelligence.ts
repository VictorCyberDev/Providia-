/**
 * G1 demand intelligence: deterministic functions over recorded growth signals. Each answer lists the signal ids it was
 * computed from, so a decision can cite exactly which signals supported it. Nothing here guesses: when a needed signal is
 * absent the answer says "unknown" (insufficient_data) instead of returning zero.
 */
import { meetsK } from "./kanon";
import { normaliseTerm } from "./normalize";

export interface GrowthSignal {
  id: string;
  kind: string;
  /** YYYY-MM-DD */
  occurredOn: string;
  dims: Record<string, unknown>;
  value: number;
  distinctUsers: number | null;
  country?: string | null;
  destination?: string | null;
  field?: string | null;
  source?: string;
}

export interface Ranked {
  key: string;
  score: number;
  signalIds: string[];
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
const ids = (a: string[]) => [...new Set(a)].sort();
const byKind = (signals: readonly GrowthSignal[], kind: string) => signals.filter((s) => s.kind === kind);
/** User-derived signals below k are never used, even if a caller handed one in. */
const usable = (s: GrowthSignal) => s.distinctUsers == null || meetsK(s.distinctUsers);

/** What users ask for: terms ranked by distinct searchers (summed across days), terms normalised so variants merge. */
export function topQuestions(signals: readonly GrowthSignal[], limit = 20): Ranked[] {
  const acc = new Map<string, Ranked>();
  for (const s of byKind(signals, "search_volume").filter(usable)) {
    const key = normaliseTerm(str(s.dims.term)).key;
    if (!key) continue;
    const cur = acc.get(key) ?? { key, score: 0, signalIds: [] };
    cur.score += s.distinctUsers ?? s.value;
    cur.signalIds.push(s.id);
    acc.set(key, cur);
  }
  return [...acc.values()].map((r) => ({ ...r, signalIds: ids(r.signalIds) })).sort((a, b) => b.score - a.score || a.key.localeCompare(b.key)).slice(0, limit);
}

export interface Unmet extends Ranked {
  zeroResultShare: number;
}

/** What users cannot find: zero-result terms, with the share of searches for that term that returned nothing. */
export function cannotFind(signals: readonly GrowthSignal[], minShare = 0.3, limit = 20): { items: Unmet[]; status: "ok" | "insufficient_data" } {
  const zero = byKind(signals, "search_zero_result").filter(usable);
  const total = byKind(signals, "search_volume").filter(usable);
  if (zero.length === 0) return { items: [], status: total.length === 0 ? "insufficient_data" : "ok" };
  const z = new Map<string, Ranked>();
  const t = new Map<string, number>();
  for (const s of total) {
    const k = normaliseTerm(str(s.dims.term)).key;
    if (k) t.set(k, (t.get(k) ?? 0) + s.value);
  }
  for (const s of zero) {
    const key = normaliseTerm(str(s.dims.term)).key;
    if (!key) continue;
    const cur = z.get(key) ?? { key, score: 0, signalIds: [] };
    cur.score += s.value;
    cur.signalIds.push(s.id);
    z.set(key, cur);
  }
  const items = [...z.values()]
    .map((r) => ({ ...r, signalIds: ids(r.signalIds), zeroResultShare: Math.min(1, r.score / Math.max(t.get(r.key) ?? r.score, r.score)) }))
    .filter((r) => r.zeroResultShare >= minShare)
    .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key))
    .slice(0, limit);
  return { items, status: "ok" };
}

export interface FunnelStepResult {
  from: string;
  to: string;
  fromCount: number | null;
  toCount: number | null;
  rate: number | null;
  signalIds: string[];
}

export const DEFAULT_FUNNELS: Record<string, string[]> = {
  discovery_to_application: ["search", "save_scholarship", "start_application"],
  activation: ["onboarding_done", "save_scholarship", "start_application"],
  upgrade: ["upgrade_click", "checkout_start", "checkout_success"],
};

/** Where conversion drops: step-to-step rates over event signals. A step with no signal gives rate null (unknown), never 0. */
export function conversionDrops(signals: readonly GrowthSignal[], funnels: Record<string, string[]> = DEFAULT_FUNNELS): Record<string, FunnelStepResult[]> {
  const events = new Map<string, { n: number; ids: string[] }>();
  for (const s of byKind(signals, "event_count").filter(usable)) {
    const name = str(s.dims.name);
    const cur = events.get(name) ?? { n: 0, ids: [] };
    cur.n += s.distinctUsers ?? s.value;
    cur.ids.push(s.id);
    events.set(name, cur);
  }
  const out: Record<string, FunnelStepResult[]> = {};
  for (const [name, steps] of Object.entries(funnels)) {
    out[name] = steps.slice(1).map((to, i) => {
      const from = steps[i]!;
      const a = events.get(from);
      const b = events.get(to);
      return {
        from,
        to,
        fromCount: a?.n ?? null,
        toCount: b?.n ?? null,
        rate: a && b && a.n > 0 ? Math.round((b.n / a.n) * 1000) / 1000 : null,
        signalIds: ids([...(a?.ids ?? []), ...(b?.ids ?? [])]),
      };
    });
  }
  return out;
}

export interface Emerging {
  market: string;
  dimension: "country" | "destination" | "field";
  recent: number;
  prior: number;
  growth: number | null;
  signalIds: string[];
}

const dayNum = (iso: string) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

/** Emerging markets: demand in the last windowDays versus the window before it, by country / destination / field. */
export function emergingMarkets(signals: readonly GrowthSignal[], asOf: string, windowDays = 14, minRecent = 10, minGrowth = 1.5): Emerging[] {
  const end = dayNum(asOf);
  const acc = new Map<string, Emerging>();
  for (const s of signals.filter((x) => (x.kind === "search_volume" || x.kind === "page_views") && usable(x))) {
    const age = end - dayNum(s.occurredOn);
    if (!(age >= 0 && age < windowDays * 2)) continue;
    for (const dimension of ["country", "destination", "field"] as const) {
      const market = s[dimension];
      if (!market) continue;
      const key = `${dimension}:${market}`;
      const cur = acc.get(key) ?? { market, dimension, recent: 0, prior: 0, growth: null, signalIds: [] };
      if (age < windowDays) cur.recent += s.value;
      else cur.prior += s.value;
      cur.signalIds.push(s.id);
      acc.set(key, cur);
    }
  }
  return [...acc.values()]
    .map((e) => ({ ...e, signalIds: ids(e.signalIds), growth: e.prior > 0 ? Math.round((e.recent / e.prior) * 100) / 100 : null }))
    // A market with no prior-window signal is "new", reported with growth null, only if recent demand clears the floor.
    .filter((e) => e.recent >= minRecent && (e.growth === null || e.growth >= minGrowth))
    .sort((a, b) => b.recent - a.recent || a.market.localeCompare(b.market));
}

/** Recurring questions: the same normalised term seen on at least minDays distinct days. */
export function recurringQuestions(signals: readonly GrowthSignal[], minDays = 3): Array<Ranked & { days: number }> {
  const acc = new Map<string, { days: Set<string>; total: number; ids: string[] }>();
  for (const s of byKind(signals, "search_volume").filter(usable)) {
    const key = normaliseTerm(str(s.dims.term)).key;
    if (!key) continue;
    const cur = acc.get(key) ?? { days: new Set<string>(), total: 0, ids: [] };
    cur.days.add(s.occurredOn);
    cur.total += s.value;
    cur.ids.push(s.id);
    acc.set(key, cur);
  }
  return [...acc.entries()]
    .filter(([, v]) => v.days.size >= minDays)
    .map(([key, v]) => ({ key, score: v.total, days: v.days.size, signalIds: ids(v.ids) }))
    .sort((a, b) => b.days - a.days || b.score - a.score || a.key.localeCompare(b.key));
}

export interface ExistingAsset {
  slug: string;
  path: string;
  /** ISO date the content was last updated or verified. */
  updatedOn: string;
}

export interface UpdateNeed {
  path: string;
  reason: "provider_changed_after_update" | "stale_with_traffic";
  views: number;
  signalIds: string[];
}

/** Content needing update: provider changes dated after the page's last update, or heavily viewed pages not updated for staleDays. */
export function contentNeedingUpdate(signals: readonly GrowthSignal[], assets: readonly ExistingAsset[], asOf: string, staleDays = 180, minViews = 20): UpdateNeed[] {
  const out: UpdateNeed[] = [];
  for (const a of assets) {
    const views = byKind(signals, "page_views").filter((s) => str(s.dims.path) === a.path && usable(s));
    const total = views.reduce((n, s) => n + s.value, 0);
    const changes = byKind(signals, "provider_change").filter((s) => str(s.dims.path) === a.path && s.occurredOn > a.updatedOn);
    if (changes.length > 0) out.push({ path: a.path, reason: "provider_changed_after_update", views: total, signalIds: ids(changes.map((s) => s.id)) });
    else if (total >= minViews && dayNum(asOf) - dayNum(a.updatedOn) > staleDays) out.push({ path: a.path, reason: "stale_with_traffic", views: total, signalIds: ids(views.map((s) => s.id)) });
  }
  return out.sort((x, y) => y.views - x.views || x.path.localeCompare(y.path));
}

export interface UtilityToCreate extends Ranked {
  basis: "zero_result" | "recurring";
}

/** Utility to create: unmet or recurring demand that no existing asset's slug covers. */
export function utilityToCreate(signals: readonly GrowthSignal[], assets: readonly ExistingAsset[], limit = 10): UtilityToCreate[] {
  const covered = assets.map((a) => new Set(normaliseTerm(a.slug.replace(/-/g, " ")).tokens));
  const isCovered = (key: string) => {
    const tokens = key.split(" ");
    return covered.some((c) => tokens.every((t) => c.has(t)));
  };
  const out: UtilityToCreate[] = [];
  for (const r of cannotFind(signals).items) if (!isCovered(r.key)) out.push({ key: r.key, score: r.score, signalIds: r.signalIds, basis: "zero_result" });
  for (const r of recurringQuestions(signals)) if (!isCovered(r.key) && !out.some((o) => o.key === r.key)) out.push({ key: r.key, score: r.score, signalIds: r.signalIds, basis: "recurring" });
  return out.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key)).slice(0, limit);
}

export interface DemandReport {
  topQuestions: Ranked[];
  cannotFind: ReturnType<typeof cannotFind>;
  conversionDrops: Record<string, FunnelStepResult[]>;
  emergingMarkets: Emerging[];
  recurringQuestions: ReturnType<typeof recurringQuestions>;
  contentNeedingUpdate: UpdateNeed[];
  utilityToCreate: UtilityToCreate[];
}

export function demandReport(signals: readonly GrowthSignal[], assets: readonly ExistingAsset[], asOf: string): DemandReport {
  return {
    topQuestions: topQuestions(signals),
    cannotFind: cannotFind(signals),
    conversionDrops: conversionDrops(signals),
    emergingMarkets: emergingMarkets(signals, asOf),
    recurringQuestions: recurringQuestions(signals),
    contentNeedingUpdate: contentNeedingUpdate(signals, assets, asOf),
    utilityToCreate: utilityToCreate(signals, assets),
  };
}
