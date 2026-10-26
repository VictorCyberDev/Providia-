import { fmtAgo, fmtN, makeTable, makeTile, num, obj, readMetric, sectionOf, str, type SectionView, type SqlSection, type Tile, type MetricResult } from "../model";

export const DISCOVERY_DEF = {
  id: "discovery",
  title: "Search and discovery",
  summary: "What the sitemaps list, what was submitted to IndexNow, and what is not connected. Search Console and public API usage are not recorded, so no figures are shown for them.",
};
const FN = "control_room_discovery()";

export interface SitemapCountRow {
  type: string;
  /** Entities of this type that have their own page. */
  withOwnPage: number;
  /** URLs actually listed in the entity sitemaps (0 when the type is not live). */
  listed: number;
  live: boolean;
}
export interface SitemapCounts {
  rows: SitemapCountRow[];
  totalListed: number;
  /** ISO date of the catalogue the counts were computed against. */
  catalogueDate: string;
}

/** Pure: the sitemap table and its tiles from counts (the server loader derives these from src/lib/discovery). */
export function buildDiscovery(raw: SqlSection | null, sqlError: string | null, sitemaps: SitemapCounts | { error: string }, nowIso: string): SectionView {
  const sql: SqlSection = raw ?? { as_of: nowIso, metrics: { indexnow: { state: "unavailable", reason: sqlError ?? "read model unavailable" } } };
  const asOf = sql.as_of;
  const sm: MetricResult<SitemapCounts> = "error" in sitemaps ? { state: "unavailable", reason: sitemaps.error } : { state: "ok", value: sitemaps };

  const urls = makeTile(
    { id: "sitemap-urls", label: "Sitemap URLs listed", definition: "URLs the entity sitemaps list: one canonical URL per live entity that has its own page. Cycles and change records canonicalise to their programme page and are not listed.", window: "Current deployment", source: "src/lib/discovery (buildEntitySitemaps, getEntityIndex); not a database query", confidence: "Computed from the catalogue deployed with this server. It states what the sitemap contains, not what Google has indexed." },
    sm,
    asOf,
    (v) => ({ value: fmtN(v.totalListed), detail: `${v.rows.filter((r) => r.live).length} of ${v.rows.length} entity types live · catalogue date ${v.catalogueDate}` }),
  );
  const indexnow = makeTile(
    { id: "indexnow", label: "IndexNow submissions", definition: "URLs in the IndexNow ledger (one row per URL, holding the latest submitted content hash) and when they were last submitted.", window: "24 hours and 7 days", source: `discovery_indexnow_submissions · ${FN}.indexnow`, confidence: "Records that a submission was sent, not that a search engine fetched or indexed the URL." },
    readMetric(sql, "indexnow"),
    asOf,
    (v) => {
      const i = obj(v);
      const total = num(i.urls_in_ledger) ?? 0;
      if (total === 0) return { value: "nothing submitted yet", detail: "the ledger is empty (submission is disabled until INDEXNOW_KEY is set)" };
      return { value: fmtN(total), detail: `URLs in ledger · ${fmtN(num(i.submitted_24h) ?? 0)} submitted in 24 h · ${fmtN(num(i.submitted_7d) ?? 0)} in 7 d · last ${fmtAgo(str(i.last_submitted_at), asOf)}` };
    },
  );
  const notConnected = (id: string, labelText: string, definition: string, reason: string): Tile => ({
    id, label: labelText, state: "not_connected", value: null, tone: "neutral", definition, window: "n/a", source: "none", asOf, confidence: "No data source exists, so nothing is estimated or shown.", reason,
  });
  const gsc = notConnected("search-console", "Search Console", "Impressions, clicks, queries and index coverage from Google Search Console.", "not connected: Search Console is not connected to Providia; no impressions, clicks or coverage numbers are available");
  const api = notConnected("public-api-usage", "Public API usage", "Requests to the public read-only API.", "not connected: public API usage is not recorded in any table, so request counts are not available");

  const typeTable = makeTable(
    { id: "sitemap-types", caption: "Sitemap URLs by entity type", columns: ["Entity type", "Live", "Entities with own page", "URLs listed"], empty: "No entity types.", note: "A type that is not live lists nothing until its page exists. Source: src/lib/discovery." },
    sm,
    (v) => v.rows.map((r) => [r.type, r.live ? "live" : "not live (feature flag)", fmtN(r.withOwnPage), fmtN(r.listed)]),
  );

  return sectionOf(DISCOVERY_DEF, asOf, [urls, indexnow, gsc, api], [typeTable]);
}
