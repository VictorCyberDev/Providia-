import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import { listEditionIndex } from "@/lib/authority/store";
import { dbReady, liveNewsroom } from "@/lib/today/public";
import type { EditionInput, NewsroomInput } from "./entities";

/**
 * Newsroom items and archived editions for the machine surfaces. Server only.
 *
 * Mirrors the public pages' read path (src/lib/today/public.ts): the database when it is configured and has rows, otherwise the
 * live compile from the repository's checked data. Unlike the page loaders it reads a THIN projection (slug, franchise, edition
 * date, title, summary, and the newest fact date): three batched queries, no content blocks, no per-item round trips, so a sitemap
 * or feed request does not hydrate every item's body. Only active assets with a published version are read, the same filter
 * the pages use, so a listed URL is one the page can render.
 */
export const MAX_ASSETS = 5_000;
const chunk = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

interface ThinAsset { slug: string; franchise: string; editionDate: string | null; title: string; summary: string; updatedOn: string | null }

async function thinAssets(db: SupabaseClient, kind: "edition" | "newsroom_item", limit: number): Promise<ThinAsset[]> {
  const { data: assets } = await db.from("growth_content_assets").select("id, slug, franchise, edition_date").eq("kind", kind).eq("status", "active").order("edition_date", { ascending: false }).order("slug", { ascending: true }).limit(limit);
  const rows = assets ?? [];
  const latest = new Map<string, { id: string; version: number; title: string; summary: string }>();
  for (const ids of chunk(rows.map((a) => a.id as string), 200)) {
    const { data: versions } = await db.from("growth_content_versions").select("id, asset_id, version, title, summary").eq("status", "published").in("asset_id", ids);
    for (const v of versions ?? []) {
      const cur = latest.get(v.asset_id as string);
      if (!cur || (v.version as number) > cur.version) latest.set(v.asset_id as string, { id: v.id as string, version: v.version as number, title: v.title as string, summary: (v.summary as string | null) ?? "" });
    }
  }
  const newest = new Map<string, string>();
  for (const ids of chunk([...latest.values()].map((v) => v.id), 100)) {
    const { data: refs } = await db.from("authority_fact_refs").select("version_id, kind, checked_at").in("version_id", ids).limit(100_000);
    for (const r of refs ?? []) {
      const when = r.checked_at as string | null;
      if (r.kind === "authority_asset" || !when) continue;
      const cur = newest.get(r.version_id as string);
      if (!cur || when > cur) newest.set(r.version_id as string, when);
    }
  }
  return rows.flatMap((a) => {
    const v = latest.get(a.id as string);
    return v ? [{ slug: a.slug as string, franchise: (a.franchise as string | null) ?? "", editionDate: (a.edition_date as string | null) ?? null, title: v.title, summary: v.summary, updatedOn: newest.get(v.id) ?? null }] : [];
  });
}

export async function loadNewsroomInputs(today: string, limit = MAX_ASSETS): Promise<NewsroomInput[]> {
  if (dbReady()) {
    try {
      const rows = await thinAssets(adminDb(), "newsroom_item", limit);
      if (rows.length) return rows.map(({ slug, franchise, title, summary, updatedOn, editionDate }) => ({ slug, franchise, title, summary, updatedOn, editionDate }));
    } catch {
      /* fall through to the live compile, as the pages do */
    }
  }
  try {
    return liveNewsroom(today).items.slice(0, limit).map((i) => ({ slug: i.draft.slug, franchise: i.franchise, title: i.draft.headline.text, summary: i.draft.summary.text, updatedOn: i.draft.updatedOn, editionDate: i.draft.editionDate }));
  } catch {
    return [];
  }
}

/** Editions that have a page: stored editions (database) plus today's live compile. The archive of the pages is the database; a past day is never invented. */
export async function loadEditionInputs(today: string, limit = 400): Promise<EditionInput[]> {
  if (dbReady()) {
    try {
      const db = adminDb();
      const [assets, index] = await Promise.all([thinAssets(db, "edition", limit), listEditionIndex(db, limit)]);
      const meta = new Map(index.map((e) => [e.date, e]));
      const rows = assets.flatMap((a) => {
        const date = a.editionDate ?? /^today-(\d{4}-\d{2}-\d{2})$/.exec(a.slug)?.[1] ?? null;
        return date ? [{ date, noNews: meta.get(date)?.noNews ?? null, itemCount: meta.get(date)?.itemCount ?? null }] : [];
      });
      if (rows.length) return rows;
    } catch {
      /* fall through */
    }
  }
  try {
    const live = liveNewsroom(today);
    return [{ date: live.edition.date, noNews: live.edition.noNews, itemCount: live.items.length }];
  } catch {
    return [];
  }
}
