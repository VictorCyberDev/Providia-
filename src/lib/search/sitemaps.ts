import type { MetadataRoute } from "next";
import { xmlEscape as escapeXml } from "@/lib/discovery/xml";
import { GUIDES } from "@/content/guides";
import { COUNTRY_REFERENCE_GUIDES, SCHOLARSHIP_REFERENCE_GUIDES, countryPath, schoolPath, featuredSchools } from "@/content/recommendation-seo";
import { TOPICS, topicBySlug } from "@/components/web/topics";
import { LOCALIZED_HUBS } from "@/content/localized-hubs";
import { opportunitiesForTaxonomy } from "./taxonomy";
import { countrySlug } from "@/components/web/countries";
import { daysLeft } from "@/components/opportunity/DeadlineChip";
import { getOpportunities, type Opportunity } from "@/data";
import { runtimeHubCountries, runtimeHubIndexable } from "@/data/runtime-country";
import { SITE_URL } from "@/lib/config";
import { compileSearchSurfaces, type SearchSurfaceCandidate } from "./surface-compiler";
import { currentProgrammeOpportunities, programmeCanonicalPath } from "./taxonomy";

export type SitemapSegment = { name: string; entries: MetadataRoute.Sitemap };
const PROGRAMME_CHUNK = 10_000;
const url = (path: string) => `${SITE_URL}${path}`;

function discoveryExtras(opportunities: Opportunity[]): SearchSurfaceCandidate[] {
  const topics = TOPICS.map((topic) => {
    const inventoryCount = opportunities.filter((opportunity) => opportunity.trust === "verified" && (!opportunity.deadline || daysLeft(opportunity.deadline) >= 0) && topic.filter(opportunity)).length;
    // The closing-soon hub has substantial editorial deadline guidance even when the live 14-day feed is sparse.
    const indexable = inventoryCount >= 3 || topic.slug === "closing-soon";
    return {
      id: `topic:${topic.slug}`,
      type: "topic" as const,
      path: `/scholarships/for/${topic.slug}`,
      intentKey: `topic:${topic.slug}`,
      priority: 80,
      inventoryCount,
      indexable,
      decision: indexable ? "index" as const : "noindex" as const,
      reasons: indexable ? ["curated-topic", "distinct-editorial-content", ...(inventoryCount >= 3 ? ["inventory-rich"] : ["verified-deadline-calendar"])] : ["curated-topic", "thin-inventory"],
    };
  });
  const countries = runtimeHubCountries(opportunities).map((code) => ({
    id: `country:${code}`,
    type: "country" as const,
    path: `/scholarships/${countrySlug(code)}`,
    intentKey: `country:${code}`,
    priority: 70,
    inventoryCount: 1,
    indexable: runtimeHubIndexable(code, opportunities),
    decision: runtimeHubIndexable(code, opportunities) ? "index" as const : "noindex" as const,
    reasons: runtimeHubIndexable(code, opportunities) ? ["curated-country", "inventory-rich"] : ["curated-country", "thin-inventory"],
  }));
  const localized = LOCALIZED_HUBS.map((hub) => {
    const count = hub.kind === "taxonomy"
      ? opportunitiesForTaxonomy(opportunities, hub.englishSlug as "fellowships" | "grants").length
      : opportunities.filter((opportunity) => {
          const topic = topicBySlug(hub.englishSlug);
          return Boolean(topic && opportunity.trust === "verified" && (!opportunity.deadline || daysLeft(opportunity.deadline) >= 0) && topic.filter(opportunity));
        }).length;
    const indexable = count >= 3;
    return {
      id: `localized:${hub.locale}:${hub.slug}`,
      type: "topic" as const,
      path: `/${hub.locale}/${hub.section}/${hub.slug}`,
      intentKey: `localized:${hub.locale}:${hub.englishSlug}`,
      priority: 72,
      inventoryCount: count,
      indexable,
      decision: indexable ? "index" as const : "noindex" as const,
      reasons: indexable ? ["localized-curated-hub", "inventory-rich"] : ["localized-curated-hub", "thin-inventory"],
    };
  });
  return [...topics, ...countries, ...localized];
}

export function buildSitemapSegments(today = new Date().toISOString().slice(0, 10), opportunities: Opportunity[] = getOpportunities()): SitemapSegment[] {
  const compiled = compileSearchSurfaces(opportunities, discoveryExtras(opportunities), [], today);
  if (compiled.conflicts.length) {
    throw new Error(`M5 query ownership conflict: ${compiled.conflicts.map((conflict) => `${conflict.intentKey}:${[conflict.ownerPath, ...conflict.competingPaths].join(",")}`).join(";")}`);
  }

  const corePaths = ["", "/scholarships", "/guides", "/install", "/check", "/pricing", "/about", "/editorial", "/methodology", "/privacy", "/terms", "/cookies", "/recommendation-letters", "/tools/scholarship-recommendation-letter", "/fr/bourses", "/es/becas", "/pt/bolsas"];
  const core: MetadataRoute.Sitemap = [
    ...corePaths.map((path) => ({ url: url(path), lastModified: today, priority: path === "" || path === "/scholarships" ? 1 : 0.5 })),
    ...GUIDES.map((guide) => ({ url: url(`/guides/${guide.slug}`), lastModified: guide.updated, priority: 0.7 })),
    ...COUNTRY_REFERENCE_GUIDES.map((country) => ({ url: url(countryPath(country)), priority: 0.7 })),
    ...SCHOLARSHIP_REFERENCE_GUIDES.map((guide) => ({ url: url(`/scholarship-references/${guide.slug}`), priority: 0.7 })),
    ...featuredSchools().map((school) => ({ url: url(schoolPath(school)), priority: 0.6 })),
  ];

  const discovery: MetadataRoute.Sitemap = compiled.surfaces
    .filter((surface) => surface.indexable && surface.type !== "programme" && surface.path !== "/scholarships")
    .map((surface) => ({
      url: url(surface.path),
      lastModified: today,
      priority: surface.type === "topic" ? 0.9 : surface.type === "country" ? 0.8 : 0.75,
    }));

  const programmes = currentProgrammeOpportunities(opportunities.filter((opportunity) => opportunity.trust === "verified"), today)
    .filter((opportunity) => opportunity.trust === "verified")
    .sort((a, b) => programmeCanonicalPath(a).localeCompare(programmeCanonicalPath(b)))
    .map((opportunity) => ({
      url: url(programmeCanonicalPath(opportunity)),
      lastModified: opportunity.lastVerified,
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

export function renderSitemapXml(entries: MetadataRoute.Sitemap): string {
  const body = entries.map((entry) => {
    const lastModified = entry.lastModified ? new Date(entry.lastModified).toISOString() : "";
    return `<url><loc>${escapeXml(entry.url)}</loc>${lastModified ? `<lastmod>${lastModified}</lastmod>` : ""}</url>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`;
}
