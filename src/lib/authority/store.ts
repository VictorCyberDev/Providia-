import type { SupabaseClient } from "@supabase/supabase-js";
import type { StoredFactRef } from "@/domain/authority/freshness";
import type { Block, ExistingAsset, FactKind } from "@/domain/authority/types";
import type { StoredAsset } from "@/domain/distribution/distributable";

/**
 * Persistence for compiled assets (M20/M21), on the M18 growth_content_* tables extended by migration 0070. Server only.
 * Writes go through the SQL functions authority_persist_asset / today_record_edition (they refuse unsourced or untraced content);
 * reads use the service role. Nothing here is reachable from a client role (RLS on, no grants).
 */
export interface PersistResult {
  action: "created" | "updated" | "noop";
  assetId: string;
  versionId: string;
  version: number;
}

export interface PublishedAsset extends StoredAsset {
  assetId: string;
  entityKey: string | null;
  editionDate: string | null;
  factRefs: StoredFactRef[];
  sources: Array<{ source_type: string; ref: string; url: string | null }>;
  publishedAt: string | null;
}

const fail = (e: { message: string } | null, what: string): never => {
  throw new Error(`${what}: ${e?.message ?? "unknown"}`);
};

export async function persistAsset(db: SupabaseClient, payload: Record<string, unknown>): Promise<PersistResult> {
  const { data, error } = await db.rpc("authority_persist_asset", { p: payload });
  if (error) fail(error, "authority_persist_asset");
  return data as PersistResult;
}

export async function recordEdition(db: SupabaseClient, p: { date: string; assetId: string; versionId: string; noNews: boolean; itemCount: number; sectionCounts: Record<string, number> }): Promise<void> {
  const { error } = await db.rpc("today_record_edition", { p: { edition_date: p.date, asset_id: p.assetId, version_id: p.versionId, no_news: p.noNews, item_count: p.itemCount, section_counts: p.sectionCounts } });
  if (error) fail(error, "today_record_edition");
}

/** The planner's view of what already exists: every active compiled asset with the fact fingerprints of its published version. */
export async function loadExistingAssets(db: SupabaseClient): Promise<ExistingAsset[]> {
  const { data: assets, error } = await db.from("growth_content_assets").select("id, slug, kind, status, title, entity_key, topic_key").not("entity_key", "is", null).limit(5000);
  if (error) fail(error, "load assets");
  const ids = (assets ?? []).map((a) => a.id as string);
  const versions = new Map<string, { id: string; version: number; hash: string | null }>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error: e2 } = await db.from("growth_content_versions").select("id, asset_id, version, content_hash").eq("status", "published").in("asset_id", ids.slice(i, i + 200));
    if (e2) fail(e2, "load versions");
    for (const v of data ?? []) versions.set(v.asset_id as string, { id: v.id as string, version: v.version as number, hash: (v.content_hash as string | null) ?? null });
  }
  const refs = new Map<string, Array<{ ref: string; fingerprint: string }>>();
  const vids = [...versions.values()].map((v) => v.id);
  for (let i = 0; i < vids.length; i += 100) {
    const { data, error: e3 } = await db.from("authority_fact_refs").select("version_id, ref, fingerprint").in("version_id", vids.slice(i, i + 100)).limit(100_000);
    if (e3) fail(e3, "load fact refs");
    for (const r of data ?? []) refs.set(r.version_id as string, [...(refs.get(r.version_id as string) ?? []), { ref: r.ref as string, fingerprint: r.fingerprint as string }]);
  }
  return (assets ?? []).map((a) => {
    const v = versions.get(a.id as string);
    return {
      slug: a.slug as string, entityKey: a.entity_key as string | null, topicKey: a.topic_key as string | null, kind: a.kind as string, status: a.status as "active" | "retired", headline: a.title as string,
      latest: v ? { version: v.version, contentHash: v.hash, published: true, factRefs: refs.get(v.id) ?? [] } : null,
    };
  });
}

type Row = Record<string, unknown>;
function toPublished(asset: Row, v: Row, refs: Row[], sources: Row[]): PublishedAsset {
  const blocks = (v.blocks as Block[] | null) ?? [];
  const factRefs = refs.map((r) => ({ ref: r.ref as string, kind: r.kind as FactKind, fingerprint: r.fingerprint as string, checkedAt: (r.checked_at as string | null) ?? null }));
  const updatedOn = factRefs.filter((f) => f.kind !== "authority_asset").map((f) => f.checkedAt).filter((d): d is string => Boolean(d)).sort().pop() ?? null;
  return {
    assetId: asset.id as string, slug: asset.slug as string, versionId: v.id as string, version: v.version as number, kind: asset.kind as "edition" | "newsroom_item", franchise: (asset.franchise as string | null) ?? "",
    title: v.title as string, summary: (v.summary as string | null) ?? "", updatedOn, blocks: blocks as StoredAsset["blocks"], entityKey: (asset.entity_key as string | null) ?? null,
    editionDate: (asset.edition_date as string | null) ?? null, factRefs, publishedAt: (v.approved_at as string | null) ?? null,
    sources: sources.map((s) => ({ source_type: s.source_type as string, ref: s.ref as string, url: (s.url as string | null) ?? null })),
  };
}

async function hydrate(db: SupabaseClient, asset: Row, v: Row): Promise<PublishedAsset> {
  const [{ data: refs }, { data: sources }] = await Promise.all([
    db.from("authority_fact_refs").select("ref, kind, fingerprint, checked_at").eq("version_id", v.id as string).limit(5000),
    db.from("growth_content_sources").select("source_type, ref, url").eq("version_id", v.id as string).limit(5000),
  ]);
  return toPublished(asset, v, refs ?? [], sources ?? []);
}

const ASSET_COLS = "id, slug, kind, status, franchise, entity_key, edition_date";
const VERSION_COLS = "id, asset_id, version, title, summary, blocks, approved_at";

/** The currently published version of an active asset, or null. A retired asset or an unpublished draft is never returned. */
export async function readPublished(db: SupabaseClient, slug: string): Promise<PublishedAsset | null> {
  const { data: asset } = await db.from("growth_content_assets").select(ASSET_COLS).eq("slug", slug).eq("status", "active").maybeSingle();
  if (!asset) return null;
  const { data: v } = await db.from("growth_content_versions").select(VERSION_COLS).eq("asset_id", asset.id as string).eq("status", "published").order("version", { ascending: false }).limit(1).maybeSingle();
  return v ? hydrate(db, asset, v) : null;
}

export async function listPublished(db: SupabaseClient, opts: { kind: "edition" | "newsroom_item"; limit: number; franchise?: string }): Promise<PublishedAsset[]> {
  let q = db.from("growth_content_assets").select(ASSET_COLS).eq("kind", opts.kind).eq("status", "active").order("edition_date", { ascending: false }).order("slug", { ascending: true }).limit(opts.limit);
  if (opts.franchise) q = q.eq("franchise", opts.franchise);
  const { data: assets } = await q;
  const out: PublishedAsset[] = [];
  for (const a of assets ?? []) {
    const { data: v } = await db.from("growth_content_versions").select(VERSION_COLS).eq("asset_id", a.id as string).eq("status", "published").order("version", { ascending: false }).limit(1).maybeSingle();
    if (v) out.push(await hydrate(db, a, v));
  }
  return out;
}

/** The archive index: which edition asset belongs to which date, and whether that day had news. */
export async function listEditionIndex(db: SupabaseClient, limit: number): Promise<Array<{ date: string; slug: string; noNews: boolean; itemCount: number }>> {
  const { data } = await db.from("today_editions").select("edition_date, no_news, item_count, asset_id, growth_content_assets(slug)").order("edition_date", { ascending: false }).limit(limit);
  return (data ?? []).map((r) => {
    const a = r.growth_content_assets as unknown as { slug: string } | { slug: string }[] | null;
    const slug = Array.isArray(a) ? a[0]?.slug : a?.slug;
    return { date: r.edition_date as string, slug: slug ?? `today-${r.edition_date}`, noNews: r.no_news as boolean, itemCount: r.item_count as number };
  });
}

/** Every published, active compiled version with the facts it rests on (for the freshness report). */
export async function loadPublishedRefs(db: SupabaseClient): Promise<Array<{ slug: string; versionId: string; refs: StoredFactRef[] }>> {
  const { data: assets, error } = await db.from("growth_content_assets").select("id, slug").not("entity_key", "is", null).eq("status", "active").limit(5000);
  if (error) fail(error, "load assets");
  const slugOf = new Map((assets ?? []).map((a) => [a.id as string, a.slug as string]));
  const ids = [...slugOf.keys()];
  const out: Array<{ slug: string; versionId: string; refs: StoredFactRef[] }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data: vs, error: e2 } = await db.from("growth_content_versions").select("id, asset_id").eq("status", "published").in("asset_id", ids.slice(i, i + 200));
    if (e2) fail(e2, "load versions");
    for (const v of vs ?? []) {
      const { data: refs } = await db.from("authority_fact_refs").select("ref, kind, fingerprint, checked_at").eq("version_id", v.id as string).limit(5000);
      out.push({ slug: slugOf.get(v.asset_id as string)!, versionId: v.id as string, refs: (refs ?? []).map((r) => ({ ref: r.ref as string, kind: r.kind as FactKind, fingerprint: r.fingerprint as string, checkedAt: (r.checked_at as string | null) ?? null })) });
    }
  }
  return out.sort((a, b) => a.slug.localeCompare(b.slug));
}

/** What the daily compile needs from storage. The Supabase implementation is below; tests use an in-memory one. */
export interface AuthorityPort {
  loadExisting(): Promise<ExistingAsset[]>;
  persist(payload: Record<string, unknown>): Promise<PersistResult>;
  readPublished(slug: string): Promise<{ assetId: string; versionId: string } | null>;
  recordEdition(p: { date: string; assetId: string; versionId: string; noNews: boolean; itemCount: number; sectionCounts: Record<string, number> }): Promise<void>;
  recordRun(date: string, report: Record<string, unknown>): Promise<void>;
}

export function supabasePort(db: SupabaseClient): AuthorityPort {
  return {
    loadExisting: () => loadExistingAssets(db),
    persist: (payload) => persistAsset(db, payload),
    async readPublished(slug) {
      const p = await readPublished(db, slug);
      return p ? { assetId: p.assetId, versionId: p.versionId } : null;
    },
    recordEdition: (p) => recordEdition(db, p),
    async recordRun(date, report) {
      const { error } = await db.from("authority_compile_runs").upsert({ run_key: `compile.${date}`, edition_date: date, status: "completed", report, finished_at: new Date().toISOString() }, { onConflict: "run_key" });
      if (error) fail(error, "authority_compile_runs");
    },
  };
}
