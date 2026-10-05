import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";

/** Public pages (home, scholarships, listings, policies) are indexable; the app, admin and invite links are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/app", "/admin", "/api", "/join", "/onboarding", "/auth", "/verify", "/signup/", "/offline", "/r/", "/unsubscribe"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
