import { makeFact, isoDay } from "./facts";
import type { AssetDraft, AssetKind, AssetLink, Block, BlockRow, BlockType, FactSnapshot, TextSegment } from "./types";

/** Small constructors the franchise compilers share. They only build the model; validation is in trace.ts. */
export const claim = (id: string, text: string, traces: string[], derived?: string[]): TextSegment => ({ id, kind: "claim", text, traces: [...new Set(traces)], ...(derived?.length ? { derived } : {}) });
export const label = (id: string, text: string): TextSegment => ({ id, kind: "label", text, traces: [] });

export function block(id: string, type: BlockType, heading: string, rows: BlockRow[], intro?: TextSegment): Block {
  return { id, type, heading: label(`${id}:h`, heading), ...(intro ? { intro } : {}), rows };
}

export const row = (refs: string[], cells: BlockRow["cells"], extra: { derived?: string[]; path?: string } = {}): BlockRow => ({ refs: [...new Set(refs)], cells, ...extra });

/** Collects the facts an asset uses, once each, in first-use order. */
export class FactPool {
  private readonly m = new Map<string, FactSnapshot>();
  use(...facts: Array<FactSnapshot | null | undefined>): string[] {
    const refs: string[] = [];
    for (const f of facts) {
      if (!f) continue;
      if (!this.m.has(f.ref)) this.m.set(f.ref, f);
      refs.push(f.ref);
    }
    return refs;
  }
  get(ref: string) {
    return this.m.get(ref);
  }
  all(): FactSnapshot[] {
    return [...this.m.values()];
  }
}

/**
 * A computed record of what an edition scan looked at ("on <date>, N verified listings were scanned, M newly verified ..."). It is
 * derived from the real data the compiler was given, never from a guess, so a "nothing new today" statement has something to trace to.
 * Its fingerprint changes whenever the counts change.
 */
export function scanFact(date: string, counts: Record<string, number>): FactSnapshot {
  const entries = Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  return makeFact({
    kind: "authority_asset",
    ref: `scan:${date}`,
    label: "Edition scan",
    value: JSON.stringify([date, entries]),
    display: `${date} ${entries.map(([k, v]) => `${k} ${v}`).join(" ")}`,
    checkedAt: date,
    sourceUrl: null,
  });
}

export const latestDate = (facts: readonly FactSnapshot[]): string | null =>
  facts.map((f) => isoDay(f.checkedAt)).filter((d): d is string => Boolean(d)).sort().pop() ?? null;

export function draftOf(p: {
  slug: string;
  kind: AssetKind;
  franchise: string;
  entityKey: string;
  topicKey: string;
  editionDate: string;
  headline: TextSegment;
  summary: TextSegment;
  blocks: Block[];
  pool: FactPool;
  links?: AssetLink[];
}): AssetDraft {
  const facts = p.pool.all();
  return {
    slug: p.slug, kind: p.kind, franchise: p.franchise, entityKey: p.entityKey, topicKey: p.topicKey, editionDate: p.editionDate,
    headline: p.headline, summary: p.summary, blocks: p.blocks, facts, links: p.links ?? [],
    updatedOn: latestDate(facts.filter((f) => f.kind !== "authority_asset")),
  };
}

/** Slugs: lowercase, hyphenated, at most 100 characters; long keys keep a hash suffix so two long keys never collide. */
export function slugOf(prefix: string, key: string, hash: (s: string) => string): string {
  const base = `${prefix}-${key}`.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (base.length <= 100) return base;
  return `${base.slice(0, 88).replace(/-+$/g, "")}-${hash(key).slice(0, 8)}`;
}
