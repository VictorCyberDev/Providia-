import { renderSitemapXml, sitemapEntriesForSegment, sitemapSegmentNames } from "@/lib/search/sitemaps";

/**
 * Per-segment views of the same builder that feeds /sitemap.xml. Not advertised in robots.txt and not submitted anywhere:
 * kept live so URLs that were once advertised do not start returning 404. Their union always equals /sitemap.xml.
 */
export const dynamicParams = false;

export function generateStaticParams() {
  return sitemapSegmentNames().map((segment) => ({ segment }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ segment: string }> }) {
  const { segment } = await params;
  const entries = sitemapEntriesForSegment(segment);
  if (!entries) return new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(renderSitemapXml(entries), {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
