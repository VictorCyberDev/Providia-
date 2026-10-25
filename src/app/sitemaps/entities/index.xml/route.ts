import { SITE_URL } from "@/lib/config";
import { liveSwitch } from "@/lib/discovery/flags";
import { buildEntitySitemaps, renderSitemapIndex } from "@/lib/discovery/sitemaps";
import { getEntityIndex } from "@/lib/discovery/source";

export const dynamic = "force-dynamic";

/** Sitemap index over the per-type entity sitemaps. Lists only live types; lastmod is the newest recorded update in each chunk. */
export function GET() {
  const segments = buildEntitySitemaps(getEntityIndex(), liveSwitch());
  return new Response(renderSitemapIndex(segments, SITE_URL), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
