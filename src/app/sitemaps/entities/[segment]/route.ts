import { currentSitemapFiles } from "@/lib/discovery/sitemap-set";
import { renderUrlset, sitemapNotFound, sitemapResponse } from "@/lib/discovery/sitemaps";

export const dynamic = "force-dynamic";

/** One entity sitemap chunk, e.g. /sitemaps/entities/course-1.xml. Unknown or non-live segments are 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ segment: string }> }) {
  const { segment } = await params;
  const file = (await currentSitemapFiles()).find((f) => f.group === "entity" && f.name === segment);
  if (!file) return sitemapNotFound();
  const response = sitemapResponse(renderUrlset(file.urls));
  // Newsroom/content entities can be published or withdrawn by the Growth Tracker without a deployment.
  response.headers.set("cache-control", "no-store, max-age=0");
  return response;
}
