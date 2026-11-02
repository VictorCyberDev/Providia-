import { buildSitemapSegments } from "@/lib/search/sitemaps";
import { getRuntimeOpportunities } from "@/data/runtime";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";
import { buildSitemapSet, type LegacySegment, type SitemapFile } from "./sitemaps";

/** Runtime sitemap segments are rebuilt from the live catalogue so validated DB rows enter SEO without a deployment. */
async function legacySegments(now = Date.now()): Promise<LegacySegment[]> {
  const day = new Date(now).toISOString().slice(0, 10);
  return buildSitemapSegments(day, await getRuntimeOpportunities());
}

/** Server only: the files the sitemap index lists right now (runtime catalogue segments plus paginated entity sitemaps). */
export async function currentSitemapFiles(): Promise<SitemapFile[]> {
  return buildSitemapSet(await getPublicIndex(), liveSwitch(), await legacySegments());
}
