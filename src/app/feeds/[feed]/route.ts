import { SITE_URL } from "@/lib/config";
import { feedAvailable, feedDef, renderAtomFeed, renderJsonFeed, selectFeedItems } from "@/lib/discovery/feeds";
import { liveSwitch } from "@/lib/discovery/flags";
import { getPublicIndex } from "@/lib/discovery/public-index";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
const CACHE = "public, max-age=0, s-maxage=900, stale-while-revalidate=3600";

/** /feeds/<slug>.json (JSON Feed 1.1) and, for the dated opportunity feeds, /feeds/<slug>.atom. */
export async function GET(_request: Request, { params }: { params: Promise<{ feed: string }> }) {
  const { feed } = await params;
  const match = /^([a-z-]+)\.(json|atom)$/.exec(feed);
  const def = match ? feedDef(match[1]) : undefined;
  if (!match || !def || !feedAvailable(def, liveSwitch()) || (match[2] === "atom" && !def.atom)) return notFound();
  const index = await getPublicIndex();
  const items = selectFeedItems(def.slug, index);
  if (match[2] === "atom") {
    return new Response(renderAtomFeed(def, items, SITE_URL, index.today), { headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": CACHE } });
  }
  return new Response(JSON.stringify(renderJsonFeed(def, items, SITE_URL)), { headers: { "content-type": "application/feed+json; charset=utf-8", "cache-control": CACHE } });
}
