import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";

/**
 * Public pages are indexable. Private areas (the app, sign-up, invite and referee links) are NOT blocked here:
 * they send "noindex", and Google can only see that if it may fetch them (blocking them causes
 * "Indexed, though blocked by robots.txt"). Only the API and admin are off limits to crawlers.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
