/**
 * Control Room expansion: the view-model vocabulary shared by every section.
 *
 * Rules enforced here (and tested in tests/unit/controlroom-*.spec.ts):
 *  - A metric whose source is missing is `not_connected`, one that failed is `unavailable`. Neither ever renders a number.
 *  - User-derived breakdowns pass through `kBreakdown` / `kScalar`, which re-apply the k-anonymity floor even if the database
 *    function already did (defence in depth). Hidden buckets are counted, never named, and a total is withheld when any is hidden.
 *  - Every tile carries its definition, window, source, as-of time and a confidence/caveat line.
 *  - Pure module: no I/O, no framework imports.
 */

export const K_FLOOR = 5;

export type TileState = "ok" | "not_connected" | "unavailable";
export type Tone = "neutral" | "good" | "attention" | "critical";

/** One metric as returned by public.control_room_probe. */
export type MetricResult<T = unknown> =
  | { state: "ok"; value: T }
  | { state: "not_connected"; missing: string[] }
  | { state: "unavailable"; reason: string };

/** What each public.control_room_<section>(p_now) function returns. */
export interface SqlSection {
  as_of: string;
  metrics: Record<string, unknown>;
}

export interface Tile {
  id: string;
  label: string;
  state: TileState;
  /** Display value. `null` whenever there is no measurement (not connected, unavailable or suppressed by the floor). */
  value: string | null;
  detail?: string;
  tone: Tone;
  definition: string;
  window: string;
  /** Tables and the SQL function/metric a reader can run to reproduce the number. */
  source: string;
  asOf: string;
  confidence: string;
  /** Why there is no value (not connected / unavailable / suppressed). */
  reason?: string;
}

export interface TableView {
  id: string;
  caption: string;
  columns: string[];
  rows: string[][];
  /** Shown instead of the table when there is nothing to list. */
  empty?: string;
  note?: string;
  state: TileState;
  reason?: string;
}

export interface SectionView {
  id: string;
  title: string;
  summary: string;
  asOf: string | null;
  /** ok: every tile measured; partial: some tiles not connected / unavailable; unavailable: the whole section failed. */
  state: "ok" | "partial" | "unavailable";
  reason?: string;
  tiles: Tile[];
  tables: TableView[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Metric envelopes
// ---------------------------------------------------------------------------------------------------------------------
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Validates an untrusted metric envelope. A missing or malformed one becomes `unavailable`, never an empty success. */
export function readMetric<T = unknown>(section: SqlSection | null | undefined, key: string): MetricResult<T> {
  const raw = section?.metrics?.[key];
  if (!isRecord(raw)) return { state: "unavailable", reason: "metric absent from the read model response" };
  if (raw.state === "ok" && "value" in raw) return { state: "ok", value: raw.value as T };
  if (raw.state === "not_connected") return { state: "not_connected", missing: Array.isArray(raw.missing) ? raw.missing.map(String) : [] };
  if (raw.state === "unavailable") return { state: "unavailable", reason: typeof raw.reason === "string" ? raw.reason : "unspecified failure" };
  return { state: "unavailable", reason: "malformed metric envelope" };
}

export function parseSqlSection(raw: unknown): SqlSection {
  if (!isRecord(raw) || typeof raw.as_of !== "string" || !isRecord(raw.metrics)) throw new Error("read model returned an unexpected shape");
  return { as_of: raw.as_of, metrics: raw.metrics };
}

export const missingText = (missing: string[]): string => {
  const names = missing.map((m) => m.replace(/^public\./, ""));
  return names.length ? `not connected: ${names.join(", ")} not present in this database` : "not connected";
};

// ---------------------------------------------------------------------------------------------------------------------
// k-anonymity
// ---------------------------------------------------------------------------------------------------------------------
export interface Breakdown {
  rows: Array<{ label: string; n: number; extra: Record<string, unknown> }>;
  hiddenBuckets: number;
  /** null when any bucket is hidden (a total would let a reader recover the hidden count by subtraction). */
  total: number | null;
}

/** Re-applies the floor to a `{rows, hidden_buckets, total}` payload (or a bare array of `{label, n}`). */
export function kBreakdown(payload: unknown, floor = K_FLOOR): Breakdown {
  const source = isRecord(payload) && Array.isArray(payload.rows) ? (payload.rows as unknown[]) : Array.isArray(payload) ? payload : [];
  const priorHidden = isRecord(payload) && typeof payload.hidden_buckets === "number" ? payload.hidden_buckets : 0;
  const kept: Breakdown["rows"] = [];
  let hidden = priorHidden;
  for (const r of source) {
    if (!isRecord(r)) continue;
    const n = Number(r.n);
    if (!Number.isFinite(n) || n <= 0) continue;
    if (n < floor) {
      hidden++;
      continue;
    }
    const { label, n: _n, ...extra } = r;
    void _n;
    kept.push({ label: String(label ?? "unknown"), n, extra });
  }
  kept.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  return { rows: kept, hiddenBuckets: hidden, total: hidden > 0 ? null : kept.reduce((s, r) => s + r.n, 0) };
}

export interface Scalar {
  /** null when suppressed or unknown. */
  n: number | null;
  suppressed: boolean;
}

/** Re-applies the floor to a `{n, suppressed}` scalar. Zero is a real zero; 1..k-1 is never shown. */
export function kScalar(payload: unknown, floor = K_FLOOR): Scalar {
  if (!isRecord(payload)) return { n: null, suppressed: false };
  const n = payload.n === null || payload.n === undefined ? null : Number(payload.n);
  if (n === null || !Number.isFinite(n)) return { n: null, suppressed: Boolean(payload.suppressed) };
  if (n > 0 && n < floor) return { n: null, suppressed: true };
  return { n, suppressed: false };
}

export const scalarText = (s: Scalar): string => (s.suppressed ? `fewer than ${K_FLOOR}` : s.n === null ? "unknown" : fmtN(s.n));

// ---------------------------------------------------------------------------------------------------------------------
// Formatting (deterministic; as-of based, never "now")
// ---------------------------------------------------------------------------------------------------------------------
export const fmtN = (n: number): string => new Intl.NumberFormat("en-GB").format(n);
export const fmtPct = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(Number(n)) ? "unknown" : `${Number(n).toFixed(Number(n) % 1 === 0 ? 0 : 1)}%`);

export function fmtWhen(iso: string | null | undefined): string {
  if (!iso) return "never recorded";
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "unknown";
  return new Date(t).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** "3 d 4 h before the as-of time". */
export function fmtAgo(iso: string | null | undefined, asOf: string): string {
  if (!iso) return "never recorded";
  const t = Date.parse(iso);
  const a = Date.parse(asOf);
  if (!Number.isFinite(t) || !Number.isFinite(a)) return "unknown";
  const min = Math.max(0, Math.round((a - t) / 60_000));
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} d ago`;
}

export const fmtHours = (h: number | null | undefined): string => {
  if (h === null || h === undefined || !Number.isFinite(Number(h))) return "unknown";
  const n = Number(h);
  return n < 48 ? `${n.toFixed(n % 1 === 0 ? 0 : 1)} h` : `${(n / 24).toFixed(1)} d`;
};

export const label = (s: string): string => s.replaceAll("_", " ");

// ---------------------------------------------------------------------------------------------------------------------
// Tile / table construction
// ---------------------------------------------------------------------------------------------------------------------
export interface TileSpec {
  id: string;
  label: string;
  definition: string;
  window: string;
  source: string;
  confidence: string;
}

export interface Formatted {
  value: string | null;
  detail?: string;
  tone?: Tone;
  /** Set when a value is deliberately withheld (k-floor). */
  reason?: string;
}

/** Builds a tile from a metric envelope. A formatter that throws on malformed data turns into `unavailable`, not a crash. */
export function makeTile<T>(spec: TileSpec, metric: MetricResult<T>, asOf: string, format: (value: T) => Formatted): Tile {
  const base = { id: spec.id, label: spec.label, definition: spec.definition, window: spec.window, source: spec.source, asOf, confidence: spec.confidence };
  if (metric.state === "not_connected") return { ...base, state: "not_connected", value: null, tone: "neutral", reason: missingText(metric.missing) };
  if (metric.state === "unavailable") return { ...base, state: "unavailable", value: null, tone: "attention", reason: `unavailable: ${metric.reason}` };
  try {
    const f = format(metric.value);
    return { ...base, state: "ok", value: f.value, detail: f.detail, tone: f.tone ?? "neutral", reason: f.reason };
  } catch (e) {
    return { ...base, state: "unavailable", value: null, tone: "attention", reason: `unavailable: malformed value (${e instanceof Error ? e.message : "unknown"})` };
  }
}

/** Same for tables: a non-ok metric yields a table that says why, never an empty-looking one. */
export function makeTable<T>(
  spec: { id: string; caption: string; columns: string[]; note?: string; empty: string },
  metric: MetricResult<T>,
  rows: (value: T) => string[][],
  extraNote?: (value: T) => string | undefined,
): TableView {
  const base = { id: spec.id, caption: spec.caption, columns: spec.columns, note: spec.note };
  if (metric.state === "not_connected") return { ...base, state: "not_connected", rows: [], reason: missingText(metric.missing) };
  if (metric.state === "unavailable") return { ...base, state: "unavailable", rows: [], reason: `unavailable: ${metric.reason}` };
  try {
    const r = rows(metric.value);
    const note = extraNote?.(metric.value);
    return { ...base, note: [spec.note, note].filter(Boolean).join(" ") || undefined, state: "ok", rows: r, empty: r.length ? undefined : spec.empty };
  } catch (e) {
    return { ...base, state: "unavailable", rows: [], reason: `unavailable: malformed value (${e instanceof Error ? e.message : "unknown"})` };
  }
}

/** A table built from a k-floored breakdown, with an honest note about hidden buckets. */
export function breakdownTable(
  spec: { id: string; caption: string; labelHeader: string; countHeader: string; note?: string; empty: string; labelOf?: (l: string) => string },
  metric: MetricResult<unknown>,
  pick: (value: unknown) => unknown = (v) => v,
): TableView {
  return makeTable(
    { id: spec.id, caption: spec.caption, columns: [spec.labelHeader, spec.countHeader], note: spec.note, empty: spec.empty },
    metric,
    (v) => kBreakdown(pick(v)).rows.map((r) => [(spec.labelOf ?? label)(r.label), fmtN(r.n)]),
    (v) => {
      const b = kBreakdown(pick(v));
      return b.hiddenBuckets > 0 ? `${b.hiddenBuckets} ${b.hiddenBuckets === 1 ? "group has" : "groups have"} fewer than ${K_FLOOR} people and ${b.hiddenBuckets === 1 ? "is" : "are"} not shown; no total is shown for the same reason.` : undefined;
    },
  );
}

export function sectionOf(def: { id: string; title: string; summary: string }, asOf: string | null, tiles: Tile[], tables: TableView[]): SectionView {
  const all = [...tiles.map((t) => t.state), ...tables.map((t) => t.state)];
  const state: SectionView["state"] = all.length > 0 && all.every((s) => s === "unavailable") ? "unavailable" : all.every((s) => s === "ok") ? "ok" : "partial";
  return { ...def, asOf, state, tiles, tables };
}

export function unavailableSection(def: { id: string; title: string; summary: string }, reason: string): SectionView {
  return { ...def, asOf: null, state: "unavailable", reason: `unavailable: ${reason}`, tiles: [], tables: [] };
}

export const obj = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
export const num = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
export const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
export const counts = (v: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(obj(v)).map(([k, n]) => [k, Number(n)]).filter(([, n]) => Number.isFinite(n as number))) as Record<string, number>;
export const countsText = (c: Record<string, number>): string =>
  Object.entries(c).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${label(k)} ${fmtN(n)}`).join(" · ");
export const countRows = (c: Record<string, number>): string[][] =>
  Object.entries(c).sort(([, a], [, b]) => b - a).map(([k, n]) => [label(k), fmtN(n)]);
