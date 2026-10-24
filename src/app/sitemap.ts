import type { MetadataRoute } from "next";
import { flattenSitemapSegments } from "@/lib/search/sitemaps";

/**
 * The canonical sitemap: one flat file listing every indexable URL exactly once. It is the only sitemap in robots.txt and
 * the one submitted to Search Console. Prerendered at build time. See docs/SITEMAP-ARCHITECTURE.md.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return flattenSitemapSegments();
}
