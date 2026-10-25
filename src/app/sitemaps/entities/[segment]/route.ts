import { liveSwitch } from "@/lib/discovery/flags";
import { buildEntitySitemaps, renderUrlset } from "@/lib/discovery/sitemaps";
import { getEntityIndex } from "@/lib/discovery/source";

export const dynamic = "force-dynamic";

/** One entity sitemap chunk, e.g. /sitemaps/entities/course-1.xml. Unknown or non-live segments are 404. */
export async function GET(_request: Request, { params }: { params: Promise<{ segment: string }> }) {
  const { segment } = await params;
  const found = buildEntitySitemaps(getEntityIndex(), liveSwitch()).find((s) => s.name === segment);
  if (!found) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(renderUrlset(found.urls), {
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" },
  });
}
