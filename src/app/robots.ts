import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { buildRobots } from "@/lib/discovery/crawlers";

/**
 * Public pages are crawlable so page-level `noindex` can be observed. Only APIs (except the public read API) and admin are blocked.
 * Crawler policy is explicit and separated by purpose (search, AI search, user-triggered agents, training): see src/lib/discovery/crawlers.ts.
 * `/sitemap.xml` stays the single advertised sitemap unless DISCOVERY_LIST_ENTITY_INDEX=1 also lists the entity sitemap index.
 * See docs/SITEMAP-ARCHITECTURE.md and docs/DISCOVERY.md.
 */
export default function robots(): MetadataRoute.Robots {
  return buildRobots({ siteUrl: SITE_URL, listEntitySitemapIndex: process.env.DISCOVERY_LIST_ENTITY_INDEX === "1" });
}
