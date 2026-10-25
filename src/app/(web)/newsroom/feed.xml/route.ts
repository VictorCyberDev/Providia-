import { DEMO_TODAY } from "@/data";
import { SITE_URL } from "@/lib/config";
import { renderAtom } from "@/lib/today/atom";
import { listItems } from "@/lib/today/public";

/** /newsroom/feed.xml: Atom 1.0 of newsroom items. An empty newsroom is an empty (valid) feed. */
export const revalidate = 900;

export async function GET() {
  const items = await listItems(100);
  return new Response(renderAtom(items, SITE_URL, DEMO_TODAY), { headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=900, stale-while-revalidate=3600" } });
}
