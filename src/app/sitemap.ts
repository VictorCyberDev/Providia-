import type { MetadataRoute } from "next";
import { additionalFlatEntries } from "@/lib/discovery/sitemaps";
import { liveSwitch } from "@/lib/discovery/flags";
import { getEntityIndex } from "@/lib/discovery/source";
import { flattenSitemapSegments } from "@/lib/search/sitemaps";

/**
 * The canonical sitemap: one flat file listing every indexable URL exactly once. It is the only sitemap in robots.txt and
 * the one submitted to Search Console. Prerendered at build time. See docs/SITEMAP-ARCHITECTURE.md.
 *
 * Entity pages (courses, paths, careers, skills, providers ...) are appended only when their type is live
 * (DISCOVERY_ENTITIES, src/lib/discovery/flags.ts) and the URL is not already listed. With default flags nothing is
 * appended, so the existing behaviour is unchanged. The per-type sitemap index lives at /sitemaps/entities/index.xml.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = flattenSitemapSegments();
  const extra = additionalFlatEntries(getEntityIndex(), liveSwitch(), base.map((entry) => entry.url));
  return extra.length ? [...base, ...extra] : base;
}
