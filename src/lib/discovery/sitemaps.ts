import type { MetadataRoute } from "next";
import type { DiscoveryEntity, EntityIndex } from "./entities";
import type { EntityType, LiveSwitch } from "./flags";

/**
 * Sitemap architecture (docs/SITEMAP-ARCHITECTURE.md): `/sitemap.xml` is a sitemap INDEX. It lists
 *
 *   - the three legacy files from the M5 search builder: /sitemaps/core.xml, /sitemaps/discovery.xml, /sitemaps/programmes-N.xml
 *   - one entity sitemap per live entity type, paginated at 10,000 URLs (well below the 50,000 URL / 50 MB protocol limit so that
 *     files stay small and cacheable): /sitemaps/entities/<type>-N.xml
 *
 * Rules:
 *  - A URL is listed only when its type is live, the entity has a page of its own AND that page asks to be indexed (`indexable`).
 *    Cycles and change records canonicalise to their programme page and are never listed; noindex pages are never listed.
 *  - Every URL appears exactly once across all files: an entity URL already listed by a legacy file is not repeated.
 *  - `<lastmod>` is a date the source recorded for the content. When unknown it is omitted; it is never "today" and never the
 *    deployment date. A legacy entry whose lastmod was only the build date (core pages, discovery hubs) has it dropped here.
 *    An index entry's lastmod is the newest lastmod inside its file, or omitted when the file has no known date.
 *  - No faceted, filtered or combinatorial URLs are generated here: one URL per canonical entity.
 */
export const SITEMAP_CHUNK = 10_000;
export interface SitemapUrl { loc: string; lastmod?: string }
export type SitemapGroup = "core" | "discovery" | "programmes" | "entity";
export interface SitemapFile { name: string; /** Site-relative path the file is served from. */ path: string; group: SitemapGroup; type?: EntityType; urls: SitemapUrl[] }
export interface LegacySegment { name: string; entries: MetadataRoute.Sitemap }

export const sitemapDate = (value: string | Date | number | null | undefined): string | undefined => {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.isFinite(Date.parse(value)) ? value : undefined;
  const t = value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

export const listableEntities = (index: EntityIndex, isLive: LiveSwitch): DiscoveryEntity[] => index.entities.filter((e) => e.hasOwnPage && e.indexable && isLive(e));

/** Per-type entity files, paginated. `exclude` holds URLs another file already lists. */
export function buildEntitySitemaps(index: EntityIndex, isLive: LiveSwitch, options: { exclude?: Set<string>; chunk?: number } = {}): SitemapFile[] {
  const chunk = options.chunk ?? SITEMAP_CHUNK;
  const byType = new Map<EntityType, DiscoveryEntity[]>();
  for (const e of listableEntities(index, isLive)) {
    if (options.exclude?.has(e.canonicalUrl)) continue;
    byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
  }
  const files: SitemapFile[] = [];
  for (const [type, entities] of [...byType.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const urls = entities.map((e) => ({ loc: e.canonicalUrl, lastmod: sitemapDate(e.updatedAt) })).sort((a, b) => a.loc.localeCompare(b.loc));
    for (let i = 0; i < urls.length; i += chunk) {
      const name = `${type}-${i / chunk + 1}.xml`;
      files.push({ name, path: `/sitemaps/entities/${name}`, group: "entity", type, urls: urls.slice(i, i + chunk) });
    }
  }
  return files;
}

/** The legacy M5 segments as files. A lastmod that is only the build date is dropped: core pages keep it for guides, discovery hubs never have one. */
export function legacyFiles(segments: LegacySegment[]): SitemapFile[] {
  return segments.map((segment) => {
    const group: SitemapGroup = segment.name === "core.xml" ? "core" : segment.name === "discovery.xml" ? "discovery" : "programmes";
    const urls = segment.entries.map((entry) => {
      const keepsDate = group === "programmes" || (group === "core" && new URL(entry.url).pathname.startsWith("/guides/"));
      const lastmod = keepsDate ? sitemapDate(entry.lastModified as string | Date | undefined) : undefined;
      return { loc: entry.url, ...(lastmod ? { lastmod } : {}) };
    });
    return { name: segment.name, path: `/sitemaps/${segment.name}`, group, urls };
  });
}

/** Every file the index lists, legacy first, then entity files; no URL is in two files. */
export function buildSitemapSet(index: EntityIndex, isLive: LiveSwitch, legacy: LegacySegment[], options: { chunk?: number } = {}): SitemapFile[] {
  const legacyList = legacyFiles(legacy);
  const exclude = new Set(legacyList.flatMap((f) => f.urls.map((u) => u.loc)));
  return [...legacyList, ...buildEntitySitemaps(index, isLive, { exclude, chunk: options.chunk })];
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export const maxLastmod = (urls: SitemapUrl[]) => urls.map((u) => u.lastmod).filter((v): v is string => Boolean(v)).sort().pop();

export const renderUrlset = (urls: SitemapUrl[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(u.lastmod)}</lastmod>` : ""}</url>`).join("")}</urlset>`;

export function renderSitemapIndex(files: SitemapFile[], siteUrl: string): string {
  const items = files.map((f) => {
    const lastmod = maxLastmod(f.urls);
    return `<sitemap><loc>${esc(`${siteUrl}${f.path}`)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}</sitemap>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join("")}</sitemapindex>`;
}

export const SITEMAP_CACHE = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
export const sitemapResponse = (xml: string) => new Response(xml, { status: 200, headers: { "content-type": "application/xml; charset=utf-8", "cache-control": SITEMAP_CACHE } });
export const sitemapNotFound = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
