import type { MetadataRoute } from "next";
import { OPPORTUNITIES } from "@/data/opportunities";
import { SITE_URL } from "@/lib/config";

/** Public pages and every live opportunity. Rebuilt with each deploy (the daily run redeploys). */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/scholarships", "/pricing", "/about", "/check", "/editorial", "/privacy", "/terms", "/cookies"].map((p) => ({ url: `${SITE_URL}${p}`, changeFrequency: "daily" as const }));
  const listings = OPPORTUNITIES.map((o) => ({ url: `${SITE_URL}/s/${o.slug}`, lastModified: o.lastVerified, changeFrequency: "weekly" as const }));
  return [...pages, ...listings];
}
