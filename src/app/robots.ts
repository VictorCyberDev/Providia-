import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";

/**
 * Public pages are crawlable so page-level `noindex` can be observed. Only APIs and admin are blocked.
 * `/sitemap.xml` is the single canonical, flat sitemap and the only one advertised. See docs/SITEMAP-ARCHITECTURE.md.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
