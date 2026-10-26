import { SITE_URL } from "@/lib/config";
import { currentSitemapFiles } from "@/lib/discovery/sitemap-set";
import { renderSitemapIndex, sitemapResponse } from "@/lib/discovery/sitemaps";

/**
 * /sitemap.xml: the canonical sitemap INDEX, the only sitemap named in robots.txt and the one submitted to Search Console.
 * It lists the core, discovery and programme files plus one paginated (10,000 URLs per file) sitemap per live entity type.
 * Served by a route handler (not app/sitemap.ts, which can only emit a flat urlset). See docs/SITEMAP-ARCHITECTURE.md.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return sitemapResponse(renderSitemapIndex(await currentSitemapFiles(), SITE_URL));
}
