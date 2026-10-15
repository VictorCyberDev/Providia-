import type { MetadataRoute } from "next";
import { GUIDES } from "@/content/guides";
import { TOPICS } from "@/components/web/topics";
import { countrySlug, hubCountries, hubIndexable } from "@/components/web/countries";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { getOpportunities } from "@/data";
import { SITE_URL } from "@/lib/config";
import { compileSearchSurfaces, type SearchSurfaceCandidate } from "./surface-compiler";
import { currentProgrammeOpportunities, programmeCanonicalPath } from "./taxonomy";

export type SitemapSegment = { name: string; entries: MetadataRoute.Sitemap };
const PROGRAMME_CHUNK = 10_000;
const url = (path: string) => `${SITE_URL}${path}`;

function discoveryExtras(): SearchSurfaceCandidate[] {
  const opportunities = getOpportunities();
  const topics = TOPICS.map((topic) => {
    const inventoryCount = opportunities.filter((opportunity) => opportunity.trust !== "warning" && daysLeft(opportunity.deadline) >= 0 && topic.filter(opportunity)).length;
    const indexable = inventoryCount >= 3;
    return {
      id: `topic:${topic.slug}`,
      type: "topic" as const,
      path: `/scholarships/for/${topic.slug}`,
      intentKey: `topic:${topic.slug}`,
      priority: 80,
      inventoryCount,
      indexable,
      decision: indexable ? "index" as const : "noindex" as const,
      reasons: indexable ? ["curated-topic", "distinct-editorial-content", "inventory-rich"] : ["curated-topic", "thin-inventory"],
    };
  });
  const countries = hubCountries().map((code) => ({
    id: `country:${code}`,
    type: "country" as const,
    path: `/scholarships/${countrySlug(code)}`,
    intentKey: `country:${code}`,
    priority: 70,
    inventoryCount: 1,
    indexable: hubIndexable(code),
    decision: hubIndexable(code) ? "index" as const : "noindex" as const,
    reasons: hubIndexable(code) ? ["curated-country", "inventory-rich"] : ["curated-country", "thin-inventory"],
  }));
  return [...topics, ...countries];
}

export function buildSitemapSegments(today = new Date().toISOString().slice(0, 10)): SitemapSegment[] {
  const opportunities = getOpportunities();
  const compiled = compileSearchSurfaces(opportunities, discoveryExtras(), [], today);
  if (compiled.conflicts.length) {
    throw new Error(`M5 query ownership conflict: ${compiled.conflicts.map((conflict) => `${conflict.intentKey}:${[conflict.ownerPath, ...conflict.competingPaths].join(",")}`).join(";")}`);
  }

  const corePaths = ["", "/scholarships", "/guides", "/install", "/check", "/pricing", "/about", "/editorial", "/methodology", "/privacy", "/terms", "/cookies"];
  const core: MetadataRoute.Sitemap = [
    ...corePaths.map((path) => ({ url: url(path), lastModified: today, changeFrequency: "daily" as const, priority: path === "" || path === "/scholarships" ? 1 : 0.5 })),
    ...GUIDES.map((guide) => ({ url: url(`/guides/${guide.slug}`), lastModified: guide.updated, changeFrequency: "monthly" as const, priority: 0.7 })),
  ];

  const discovery: MetadataRoute.Sitemap = compiled.surfaces
    .filter((surface) => surface.indexable && surface.type !== "programme" && surface.path !== "/scholarships")
    .map((surface) => ({
      url: url(surface.path),
      lastModified: today,
      changeFrequency: "daily" as const,
      priority: surface.type === "topic" ? 0.9 : surface.type === "country" ? 0.8 : 0.75,
    }));

  const programmes = currentProgrammeOpportunities(opportunities, today)
    .filter((opportunity) => opportunity.trust !== "warning")
    .sort((a, b) => programmeCanonicalPath(a).localeCompare(programmeCanonicalPath(b)))
    .map((opportunity) => ({
      url: url(programmeCanonicalPath(opportunity)),
      lastModified: opportunity.lastVerified,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

  const segments: SitemapSegment[] = [
    { name: "core.xml", entries: core },
    { name: "discovery.xml", entries: discovery },
  ];
  for (let index = 0; index < programmes.length; index += PROGRAMME_CHUNK) {
    segments.push({ name: `programmes-${index / PROGRAMME_CHUNK + 1}.xml`, entries: programmes.slice(index, index + PROGRAMME_CHUNK) });
  }
  return segments;
}

export function flattenSitemapSegments(today?: string): MetadataRoute.Sitemap {
  return buildSitemapSegments(today).flatMap((segment) => segment.entries);
}

export function sitemapSegmentNames(today?: string): string[] {
  return buildSitemapSegments(today).map((segment) => segment.name);
}

export function sitemapEntriesForSegment(name: string, today?: string): MetadataRoute.Sitemap | null {
  return buildSitemapSegments(today).find((segment) => segment.name === name)?.entries ?? null;
}

const escapeXml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export function renderSitemapXml(entries: MetadataRoute.Sitemap): string {
  const body = entries.map((entry) => {
    const lastModified = entry.lastModified ? new Date(entry.lastModified).toISOString() : "";
    return `<url><loc>${escapeXml(entry.url)}</loc>${lastModified ? `<lastmod>${lastModified}</lastmod>` : ""}</url>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}
