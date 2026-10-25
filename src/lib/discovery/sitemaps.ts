import type { DiscoveryEntity, EntityIndex } from "./entities";
import type { EntityType, LiveSwitch } from "./flags";

/**
 * Entity sitemap architecture: a sitemap INDEX plus one sitemap per entity type, paginated at 10,000 URLs (well below
 * the 50,000 / 50 MB protocol limit so chunks stay small and cacheable).
 *
 *  - A URL is listed only when its type is live (`isLive`) AND the entity has its own page (`hasOwnPage`).
 *    Cycles and change records canonicalise to their programme page and are never listed.
 *  - `<lastmod>` is the entity's recorded `updatedAt`. When unknown it is omitted; it is never "today" or build time.
 *    An index entry's lastmod is the max of its chunk, or omitted when the chunk has no known date.
 *  - No faceted, filtered or combinatorial URLs are generated here: one URL per canonical entity.
 */
export const SITEMAP_CHUNK = 10_000;
export interface SitemapUrl { loc: string; lastmod?: string }
export interface EntitySitemapSegment { name: string; type: EntityType; urls: SitemapUrl[] }

const sitemapDate = (value: string | null): string | undefined => {
  if (!value) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.isFinite(Date.parse(value)) ? value : undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
};

export const listableEntities = (index: EntityIndex, isLive: LiveSwitch): DiscoveryEntity[] => index.entities.filter((e) => e.hasOwnPage && isLive(e));

export function buildEntitySitemaps(index: EntityIndex, isLive: LiveSwitch): EntitySitemapSegment[] {
  const byType = new Map<EntityType, DiscoveryEntity[]>();
  for (const e of listableEntities(index, isLive)) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
  const segments: EntitySitemapSegment[] = [];
  for (const [type, entities] of [...byType.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const urls = entities.map((e) => ({ loc: e.canonicalUrl, lastmod: sitemapDate(e.updatedAt) })).sort((a, b) => a.loc.localeCompare(b.loc));
    for (let i = 0; i < urls.length; i += SITEMAP_CHUNK) segments.push({ name: `${type}-${i / SITEMAP_CHUNK + 1}.xml`, type, urls: urls.slice(i, i + SITEMAP_CHUNK) });
  }
  return segments;
}

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export const maxLastmod = (urls: SitemapUrl[]) => urls.map((u) => u.lastmod).filter((v): v is string => Boolean(v)).sort().pop();

export const renderUrlset = (urls: SitemapUrl[]) =>
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(u.lastmod)}</lastmod>` : ""}</url>`).join("")}</urlset>`;

export function renderSitemapIndex(segments: EntitySitemapSegment[], siteUrl: string): string {
  const items = segments.map((s) => {
    const lastmod = maxLastmod(s.urls);
    return `<sitemap><loc>${esc(`${siteUrl}/sitemaps/entities/${s.name}`)}</loc>${lastmod ? `<lastmod>${esc(lastmod)}</lastmod>` : ""}</sitemap>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items.join("")}</sitemapindex>`;
}

/** Entity URLs that a flat sitemap does not already list. With default flags this is empty (programmes and guides are already in it). */
export function additionalFlatEntries(index: EntityIndex, isLive: LiveSwitch, existingUrls: Iterable<string>): Array<{ url: string; lastModified?: string }> {
  const have = new Set(existingUrls);
  return buildEntitySitemaps(index, isLive).flatMap((s) => s.urls).filter((u) => !have.has(u.loc)).map((u) => ({ url: u.loc, ...(u.lastmod ? { lastModified: u.lastmod } : {}) }));
}
