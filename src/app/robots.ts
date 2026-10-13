import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { sitemapSegmentNames } from "@/lib/search/sitemaps";

/**
 * Public pages are crawlable so page-level `noindex` can be observed. Only APIs and admin are blocked.
 * M5 advertises segmented sitemaps; `/sitemap.xml` remains available as a compatibility aggregate.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] }],
    sitemap: sitemapSegmentNames().map((name) => `${SITE_URL}/sitemaps/${name}`),
  };
}
