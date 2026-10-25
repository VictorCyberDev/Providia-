import { currentSitemapFiles } from "@/lib/discovery/sitemap-set";
import { renderUrlset, sitemapNotFound, sitemapResponse } from "@/lib/discovery/sitemaps";

/**
 * The legacy M5 files, listed in the /sitemap.xml index: /sitemaps/core.xml, /sitemaps/discovery.xml, /sitemaps/programmes-N.xml.
 * Entity files live under /sitemaps/entities/. Unknown names are 404.
 */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ segment: string }> }) {
  const { segment } = await params;
  const file = (await currentSitemapFiles()).find((f) => f.group !== "entity" && f.name === segment);
  return file ? sitemapResponse(renderUrlset(file.urls)) : sitemapNotFound();
}
