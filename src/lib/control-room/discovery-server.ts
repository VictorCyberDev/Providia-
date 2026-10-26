import { buildEntitySitemaps } from "@/lib/discovery/sitemaps";
import { ENTITY_TYPES, liveSwitch } from "@/lib/discovery/flags";
import { getEntityIndex } from "@/lib/discovery/source";
import type { SitemapCounts } from "./sections/discovery";

/** Server only. Sitemap URL counts by entity type, derived from the same entity index the sitemaps are generated from. */
export function loadSitemapCounts(): SitemapCounts {
  const isLive = liveSwitch();
  const index = getEntityIndex({ isLive: () => true });
  const segments = buildEntitySitemaps(index, isLive);
  const listedByType = new Map<string, number>();
  for (const s of segments) {
    if (!s.type) continue;
    listedByType.set(s.type, (listedByType.get(s.type) ?? 0) + s.urls.length);
  }
  const rows = ENTITY_TYPES.map((type) => ({
    type,
    live: isLive({ type }),
    withOwnPage: index.entities.filter((e) => e.type === type && e.hasOwnPage).length,
    listed: listedByType.get(type) ?? 0,
  }));
  return { rows, totalListed: rows.reduce((s, r) => s + r.listed, 0), catalogueDate: index.today };
}
