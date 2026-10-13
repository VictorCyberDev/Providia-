import type { MetadataRoute } from "next";
import { flattenSitemapSegments } from "@/lib/search/sitemaps";

/** Backward-compatible aggregate sitemap. M5 also publishes segmented sitemap feeds referenced from robots.txt. */
export default function sitemap(): MetadataRoute.Sitemap {
  return flattenSitemapSegments();
}
