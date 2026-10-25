import { buildSitemapSegments } from "@/lib/search/sitemaps";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";
import { buildSitemapSet, type SitemapFile } from "./sitemaps";

/** Server only: the files the sitemap index lists right now (legacy M5 segments plus paginated entity sitemaps). */
export async function currentSitemapFiles(): Promise<SitemapFile[]> {
  return buildSitemapSet(await getPublicIndex(), liveSwitch(), buildSitemapSegments());
}
