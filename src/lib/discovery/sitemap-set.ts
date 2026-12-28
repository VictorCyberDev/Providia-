import { buildSitemapSegments } from "@/lib/search/sitemaps";
import { getRuntimeOpportunityArchives, getRuntimeOpportunities } from "@/data/runtime";
import { SITE_URL } from "@/lib/config";
import { programmeCanonicalPath } from "@/lib/search";
import { liveSwitch } from "./flags";
import { getPublicIndex } from "./public-index";
import { buildSitemapSet, type LegacySegment, type SitemapFile } from "./sitemaps";

/** Runtime sitemap segments are rebuilt from the live catalogue so validated DB rows enter SEO without a deployment. */
async function legacySegments(now = Date.now()): Promise<LegacySegment[]> {
  const day = new Date(now).toISOString().slice(0, 10);
  const [opportunities, archives] = await Promise.all([getRuntimeOpportunities(), getRuntimeOpportunityArchives()]);
  const segments = buildSitemapSegments(day, opportunities);
  const listed = new Set(segments.flatMap((segment) => segment.entries.map((entry) => entry.url)));
  const archiveEntries = archives
    .map((archive) => ({
      url: `${SITE_URL}${programmeCanonicalPath(archive)}`,
      lastModified: archive.lastVerified,
      priority: 0.55,
    }))
    .filter((entry) => !listed.has(entry.url));
  if (archiveEntries.length) {
    let programmeSegment = segments.find((segment) => segment.name.startsWith("programmes-"));
    if (!programmeSegment) {
      programmeSegment = { name: "programmes-1.xml", entries: [] };
      segments.push(programmeSegment);
    }
    programmeSegment.entries.push(...archiveEntries);
  }
  return segments;
}

/** Server only: the files the sitemap index lists right now (runtime catalogue segments plus paginated entity sitemaps). */
export async function currentSitemapFiles(): Promise<SitemapFile[]> {
  return buildSitemapSet(await getPublicIndex(), liveSwitch(), await legacySegments());
}
