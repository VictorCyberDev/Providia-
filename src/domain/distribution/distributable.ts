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
const SECONDARY = ["deadline", "timeLeft", "recorded", "nextConfirmedDeadline", "minutes", "hours", "importance"] as const;
const SKIP_BLOCKS = new Set(["provenance", "index", "prose"]);

function line(r: BlockRow): string | null {
  const cell = (keys: readonly string[]) => {
    for (const k of keys) {
      const v = r.cells[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number") return String(v);
    }
    return null;
  };
  const p = cell(PRIMARY);
  if (!p) return null;
  const open = r.cells.openNow;
  const s = typeof open === "number" ? `${open} open` : cell(SECONDARY);
  return s ? `${p}: ${s}` : p;
}

export function toDistributable(a: StoredAsset, siteUrl: string): DistributableAsset {
  const base = siteUrl.replace(/\/$/, "");
  const path = a.kind === "edition" ? `/today/${a.slug.replace(/^today-/, "")}` : `/newsroom/${a.slug}`;
  const highlights: Highlight[] = [];
  for (const b of a.blocks) {
    if (SKIP_BLOCKS.has(b.type)) continue;
    for (const r of b.rows) {
      const text = line(r);
      if (text) highlights.push({ text, url: r.path ? `${base}${r.path}` : null });
    }
  }
  return { slug: a.slug, versionId: a.versionId, version: a.version, kind: a.kind, franchise: a.franchise, title: a.title, summary: a.summary, canonicalUrl: `${base}${path}`, path, updatedOn: a.updatedOn, highlights, siteUrl: base };
}
