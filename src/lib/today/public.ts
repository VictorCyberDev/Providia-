import type { SupabaseClient } from "@supabase/supabase-js";
import { assessFreshness } from "@/domain/authority/freshness";
import { compileNewsroom, type NewsroomResult } from "@/domain/today/edition";
import { DEMO_TODAY } from "@/data";
import { adminDb } from "@/lib/collector/db";
import { currentFactIndex } from "@/lib/authority/freshness-job";
import { listEditionIndex, listPublished, readPublished } from "@/lib/authority/store";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { loadNewsroomInput } from "./source";
import { viewFromDraft, viewFromPublished, type AssetView } from "./view";

/**
 * Read side of the public newsroom (server only). Published rows come from the database (written by the compile cron); when the
 * database is not configured, or has nothing stored for the requested page yet, today's page is compiled live from the repository's
 * verified data with the same pure compilers, and marked `origin: "live"`. A past date is never reconstructed: dates are archived by
 * the cron, and an unstored past date is simply not found (we do not recompile history from today's data and call it that day's).
 */
export const dbReady = (): boolean => SUPABASE_ON && Boolean(process.env.SUPABASE_SECRET_KEY);
const db = (): SupabaseClient | null => (dbReady() ? adminDb() : null);

let liveCache: { date: string; result: NewsroomResult } | null = null;
export function liveNewsroom(date: string = DEMO_TODAY): NewsroomResult {
  if (liveCache?.date !== date) liveCache = { date, result: compileNewsroom(loadNewsroomInput(date)) };
  return liveCache.result;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (s: string) => ISO.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

async function freshnessOf(p: Parameters<typeof viewFromPublished>[0]) {
  try {
    return assessFreshness(p.factRefs.filter((r) => r.kind !== "authority_asset" && r.kind !== "demand_object"), currentFactIndex(loadNewsroomInput(DEMO_TODAY)), DEMO_TODAY);
  } catch {
    return null;
  }
}

export async function getEdition(date: string): Promise<{ view: AssetView; sections: Array<{ heading: string; items: Array<{ headline: string; path: string }> }> } | null> {
  const client = db();
  if (client) {
    try {
      const p = await readPublished(client, `today-${date}`);
      if (p) {
        const meta = (await listEditionIndex(client, 400)).find((e) => e.date === date);
        return withSections(viewFromPublished(p, await freshnessOf(p), meta?.noNews ?? null));
      }
    } catch {
      /* fall through to live */
    }
  }
  if (date !== DEMO_TODAY) return null;
  const r = liveNewsroom(date);
  return withSections(viewFromDraft(r.edition.draft, r.edition.noNews));
}

function withSections(view: AssetView) {
  const idx = view.blocks.find((b) => b.type === "index");
  const groups = new Map<string, Array<{ headline: string; path: string }>>();
  const add = (heading: string, item: { headline: string; path: string }) => groups.set(heading, [...(groups.get(heading) ?? []), item]);
  for (const r of idx?.rows ?? []) {
    const item = { headline: String(r.cells.headline ?? ""), path: r.path ?? "" };
    add(String(r.cells.section ?? ""), item);
    for (const extra of String(r.cells.also ?? "").split(" | ").filter(Boolean)) add(extra, item);
  }
  return { view, sections: [...groups.entries()].map(([heading, items]) => ({ heading, items })) };
}

export async function getItem(slug: string): Promise<AssetView | null> {
  const client = db();
  if (client) {
    try {
      const p = await readPublished(client, slug);
      if (p && p.kind === "newsroom_item") return viewFromPublished(p, await freshnessOf(p), null);
    } catch {
      /* fall through */
    }
  }
  const hit = liveNewsroom().items.find((i) => i.draft.slug === slug);
  return hit ? viewFromDraft(hit.draft, null) : null;
}

export interface NewsroomListing {
  slug: string;
  franchise: string;
  title: string;
  summary: string;
  updatedOn: string | null;
  editionDate: string | null;
  origin: "published" | "live";
}

export async function listItems(limit = 60): Promise<NewsroomListing[]> {
  const client = db();
  if (client) {
    try {
      const rows = await listPublished(client, { kind: "newsroom_item", limit });
      if (rows.length) return rows.map((p) => ({ slug: p.slug, franchise: p.franchise, title: p.title, summary: p.summary, updatedOn: p.updatedOn, editionDate: p.editionDate, origin: "published" as const }));
    } catch {
      /* fall through */
    }
  }
  return liveNewsroom().items.slice(0, limit).map((i) => ({ slug: i.draft.slug, franchise: i.franchise, title: i.draft.headline.text, summary: i.draft.summary.text, updatedOn: i.draft.updatedOn, editionDate: i.draft.editionDate, origin: "live" as const }));
}

export async function listArchive(limit = 90): Promise<Array<{ date: string; noNews: boolean | null; itemCount: number | null }>> {
  const client = db();
  if (client) {
    try {
      const rows = await listEditionIndex(client, limit);
      if (rows.length) return rows.map((r) => ({ date: r.date, noNews: r.noNews, itemCount: r.itemCount }));
    } catch {
      /* fall through */
    }
  }
  const r = liveNewsroom();
  return [{ date: r.edition.date, noNews: r.edition.noNews, itemCount: r.items.length }];
}
