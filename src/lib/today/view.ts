import { deriveSources } from "@/domain/authority/assemble";
import type { FreshnessReport } from "@/domain/authority/freshness";
import type { AssetDraft, Block } from "@/domain/authority/types";
import type { PublishedAsset } from "@/lib/authority/store";

/** What a public page renders. Built from a stored published version, or (when none is stored yet) from a live compile. */
export interface AssetView {
  slug: string;
  kind: "edition" | "newsroom_item";
  franchise: string;
  title: string;
  summary: string;
  blocks: Block[];
  /** Latest date a fact on the page was recorded, or null. Never "today". */
  updatedOn: string | null;
  /** The date this page was first compiled (stored assets), or the edition date. */
  editionDate: string | null;
  /** Official pages the facts were recorded from, and the Providia pages they came from. */
  officialSources: string[];
  /** published = read from the database; live = compiled from the repository's verified data just now (not yet stored). */
  origin: "published" | "live";
  /** True when a fact this page rests on changed after it was compiled. */
  needsUpdate: boolean;
  noNews: boolean | null;
  version: number | null;
}

/** Official-source links are rendered as anchors, so only absolute http(s) URLs may reach a page (a stored `javascript:` or `data:` ref is dropped, PUB-08). Some official pages are still http-only. */
export const publicWebUrl = (u: unknown): u is string => typeof u === "string" && /^https?:\/\/[^\s<>"']+$/.test(u) && u.length <= 500;

export function viewFromDraft(d: AssetDraft, noNews: boolean | null): AssetView {
  return {
    slug: d.slug, kind: d.kind, franchise: d.franchise, title: d.headline.text, summary: d.summary.text, blocks: d.blocks, updatedOn: d.updatedOn, editionDate: d.editionDate,
    officialSources: [...new Set(deriveSources(d.facts).filter((s) => s.source_type === "official_url").map((s) => s.ref).filter(publicWebUrl))], origin: "live", needsUpdate: false, noNews, version: null,
  };
}

export function viewFromPublished(p: PublishedAsset, freshness: FreshnessReport | null, noNews: boolean | null): AssetView {
  return {
    slug: p.slug, kind: p.kind, franchise: p.franchise, title: p.title, summary: p.summary, blocks: p.blocks as unknown as Block[], updatedOn: p.updatedOn, editionDate: p.editionDate,
    officialSources: [...new Set(p.sources.filter((s) => s.source_type === "official_url").map((s) => s.ref).filter(publicWebUrl))], origin: "published", needsUpdate: freshness?.state === "needs_update", noNews, version: p.version,
  };
}
