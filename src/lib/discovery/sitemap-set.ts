import { buildSitemapSegmentsFromCatalogue } from "@/lib/search/sitemaps";
import { getLiveOpportunities } from "@/lib/opportunities/live";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";
import { buildSitemapSet, type LegacySegment, type SitemapFile } from "./sitemaps";

/** Runtime legacy segments are memoised briefly so DB-only programmes become indexable without a deployment. */
const TTL_MS = 10 * 60_000;
let legacy: { day: string; at: number; segments: LegacySegment[] } | null = null;

async function legacySegments(now = Date.now()): Promise<LegacySegment[]> {
  const day = new Date(now).toISOString().slice(0, 10);
  if (legacy && legacy.day === day && now - legacy.at < TTL_MS) return legacy.segments;
  legacy = { day, at: now, segments: buildSitemapSegmentsFromCatalogue(await getLiveOpportunities(), day) };
  return legacy.segments;
}

/** Server only: the files the sitemap index lists right now (runtime opportunity segments plus paginated entity sitemaps). */
export async function currentSitemapFiles(): Promise<SitemapFile[]> {
  return buildSitemapSet(await getPublicIndex(), liveSwitch(), await legacySegments());
}
