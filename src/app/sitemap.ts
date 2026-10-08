import type { MetadataRoute } from "next";
import { OPPORTUNITIES } from "@/data/opportunities";
import { GUIDES } from "@/content/guides";
import { TOPICS } from "@/components/web/topics";
import { countrySlug, hubCountries, hubIndexable } from "@/components/web/countries";
import { SITE_URL } from "@/lib/config";

/** Public pages, hubs, guides and every live opportunity. Rebuilt with each deploy (the collector redeploys daily). */
export default function sitemap(): MetadataRoute.Sitemap {
  const today = new Date().toISOString().slice(0, 10);
  const pages = ["", "/scholarships", "/guides", "/install", "/check", "/pricing", "/about", "/editorial", "/privacy", "/terms", "/cookies"].map((p) => ({ url: `${SITE_URL}${p}`, lastModified: today, changeFrequency: "daily" as const, priority: p === "" || p === "/scholarships" ? 1 : 0.5 }));
  const topics = TOPICS.map((t) => ({ url: `${SITE_URL}/scholarships/for/${t.slug}`, lastModified: today, changeFrequency: "daily" as const, priority: 0.9 }));
  const countries = hubCountries().filter(hubIndexable).map((c) => ({ url: `${SITE_URL}/scholarships/${countrySlug(c)}`, lastModified: today, changeFrequency: "daily" as const, priority: 0.8 }));
  const guides = GUIDES.map((g) => ({ url: `${SITE_URL}/guides/${g.slug}`, lastModified: g.updated, changeFrequency: "monthly" as const, priority: 0.7 }));
  const listings = OPPORTUNITIES.filter((o) => o.trust !== "warning").map((o) => ({ url: `${SITE_URL}/s/${o.slug}`, lastModified: o.lastVerified, changeFrequency: "weekly" as const, priority: 0.6 }));
  return [...pages, ...topics, ...countries, ...guides, ...listings];
}
