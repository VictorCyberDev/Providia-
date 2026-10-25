import { buildSitemapSegments } from "@/lib/search/sitemaps";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";
import { buildSitemapSet, type LegacySegment, type SitemapFile } from "./sitemaps";

/** The legacy M5 segments depend only on the catalogue and the date, so they are memoised per day for a few minutes (a request costs ~60 ms to rebuild them). */
const TTL_MS = 10 * 60_000;
let legacy: { day: string; at: number; segments: LegacySegment[] } | null = null;

function legacySegments(now = Date.now()): LegacySegment[] {
  const day = new Date(now).toISOString().slice(0, 10);
  if (legacy && legacy.day === day && now - legacy.at < TTL_MS) return legacy.segments;
  legacy = { day, at: now, segments: buildSitemapSegments(day) };
  return legacy.segments;
}

/** Server only: the files the sitemap index lists right now (legacy M5 segments plus paginated entity sitemaps). */
export async function currentSitemapFiles(): Promise<SitemapFile[]> {
  return buildSitemapSet(await getPublicIndex(), liveSwitch(), legacySegments());
}
