import type { Metadata } from "next";
import type { DiscoveryEntity, EntityIndex } from "@/lib/discovery/entities";
import { jsonLdFor } from "@/lib/discovery/jsonld";
import type { PageMeta, PageVerdict } from "./model";

/**
 * Page metadata for graph pages. The canonical is the discovery canonical path (relative; metadataBase makes it absolute),
 * never a query string. A thin page (verdict "noindex") stays reachable for people but asks engines not to index it.
 */
export function graphMetadata(meta: PageMeta, canonicalPath: string, verdict: PageVerdict = "ok"): Metadata {
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: canonicalPath },
    robots: verdict === "ok" ? undefined : { index: false, follow: true },
    openGraph: { type: "website", title: meta.title, description: meta.description, url: canonicalPath },
    twitter: { card: "summary", title: meta.title, description: meta.description },
  };
}

/**
 * The entity's own JSON-LD from the discovery builder. One page-level correction: a learning path whose steps are all
 * unpublished would otherwise carry an empty ItemList, so the list is dropped rather than shown with zero items.
 */
export function entityJsonLd(entity: DiscoveryEntity, index: EntityIndex): Record<string, unknown> | null {
  const ld = jsonLdFor(entity, index);
  if (!ld) return null;
  const main = ld.mainEntity as { numberOfItems?: number } | undefined;
  if (entity.type === "path" && main && !main.numberOfItems) {
    const rest = { ...ld };
    delete rest.mainEntity;
    return rest;
  }
  return ld;
}
