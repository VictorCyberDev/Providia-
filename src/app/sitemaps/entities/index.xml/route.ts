import { SITE_URL } from "@/lib/config";
import { currentSitemapFiles } from "@/lib/discovery/sitemap-set";
import { renderSitemapIndex, sitemapResponse } from "@/lib/discovery/sitemaps";

export const dynamic = "force-dynamic";

/** The entity files only (a subset of what /sitemap.xml lists, kept so earlier links keep working). Not named in robots.txt. */
export async function GET() {
  return sitemapResponse(renderSitemapIndex((await currentSitemapFiles()).filter((f) => f.group === "entity"), SITE_URL));
}
