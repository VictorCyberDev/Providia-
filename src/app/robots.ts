import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/config";
import { buildRobots } from "@/lib/discovery/crawlers";
import { stagingDiscovery, stagingRobots } from "@/lib/staging-discovery";

/**
 * Public pages are crawlable so page-level `noindex` can be observed. Only APIs (except the public read API) and admin are blocked.
 * Crawler policy is explicit and separated by purpose (search, AI search, user-triggered agents, training): see src/lib/discovery/crawlers.ts.
 * `/sitemap.xml` is the single advertised sitemap: a sitemap index that lists every other sitemap file.
 * See docs/SITEMAP-ARCHITECTURE.md and docs/DISCOVERY.md.
 */
export default function robots(): MetadataRoute.Robots {
  if (stagingDiscovery()) return stagingRobots();
  return buildRobots({ siteUrl: SITE_URL });
}
