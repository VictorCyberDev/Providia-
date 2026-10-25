import type { BlockRow } from "@/domain/authority/types";
import type { DistributableAsset, Highlight } from "./types";

/**
 * Builds the channel input from a STORED asset version (blocks as persisted by authority_persist_asset). Highlights are one-line
 * renderings of utility block rows; every value in them was validated against the asset's facts when the asset was compiled.
 */
export interface StoredAsset {
  slug: string;
  versionId: string;
  version: number;
  kind: "edition" | "newsroom_item";
  franchise: string;
  title: string;
  summary: string;
  updatedOn: string | null;
  blocks: Array<{ id: string; type: string; heading: { text: string }; rows: BlockRow[] }>;
}

const PRIMARY = ["opportunity", "title", "name", "course", "skill", "simulation", "type", "headline"] as const;
/** The second half of a highlight line, with a static word that says what the value is (so "9 October 2026" is never bare). */
const SECONDARY: Array<[key: string, prefix: string]> = [
  ["deadline", "closes "], ["recorded", "change recorded "], ["nextConfirmedDeadline", "next deadline "], ["minutes", ""], ["hours", ""], ["importance", ""],
];
const SKIP_BLOCKS = new Set(["provenance", "index", "prose"]);

function line(r: BlockRow): string | null {
  const str = (k: string) => {
    const v = r.cells[k];
    return typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null;
  };
  const p = PRIMARY.map(str).find(Boolean) ?? null;
  if (!p) return null;
  const open = r.cells.openNow;
  if (typeof open === "number") return `${p}: ${open} open`;
  const sec = SECONDARY.map(([k, prefix]) => (str(k) ? `${prefix}${str(k)}` : null)).find(Boolean);
  return sec ? `${p}: ${sec}` : p;
}

export function toDistributable(a: StoredAsset, siteUrl: string): DistributableAsset {
  const base = siteUrl.replace(/\/$/, "");
  const path = a.kind === "edition" ? `/today/${a.slug.replace(/^today-/, "")}` : `/newsroom/${a.slug}`;
  const highlights: Highlight[] = [];
  const seen = new Set<string>();
  for (const b of a.blocks) {
    if (SKIP_BLOCKS.has(b.type)) continue;
    for (const r of b.rows) {
      const text = line(r);
      // the same listing can appear in several sections of an edition; a channel message lists it once
      if (text && !seen.has(text)) {
        seen.add(text);
        highlights.push({ text, url: r.path ? `${base}${r.path}` : null });
      }
    }
  }
  return { slug: a.slug, versionId: a.versionId, version: a.version, kind: a.kind, franchise: a.franchise, title: a.title, summary: a.summary, canonicalUrl: `${base}${path}`, path, updatedOn: a.updatedOn, highlights, siteUrl: base };
}
