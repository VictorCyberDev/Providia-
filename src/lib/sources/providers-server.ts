import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import { getEntityIndex } from "@/lib/discovery/source";
import { liveSwitch, type EntityIndex } from "@/lib/discovery/entities";
import { DEMO_TODAY } from "@/data";
import { NO_TRUST, summariseSources, type HealthRowIn, type ProviderTrust, type SourceRowIn } from "./providers";

/**
 * Server-only. The provider entity index (provider pages are live regardless of DISCOVERY_ENTITIES, which only decides what
 * machine surfaces list) and the source network's public summary for one provider.
 */

let cache: { key: string; index: EntityIndex } | null = null;
export function providerIndex(today: string = DEMO_TODAY): EntityIndex {
  const base = liveSwitch();
  const key = `${today}|${process.env.DISCOVERY_ENTITIES ?? ""}`;
  if (cache?.key === key) return cache.index;
  const index = getEntityIndex({ today, isLive: (e) => base(e) || e.type === "provider" });
  cache = { key, index };
  return index;
}

const configured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
const TIMEOUT_MS = 4000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(new Error("provider read timed out")), TIMEOUT_MS); })]).finally(() => clearTimeout(t!));
}

/** Verified domains, source health summary and correction availability for a provider. Never throws: unknown on any failure. */
export async function loadProviderTrust(slug: string, deps: { db?: SupabaseClient | null } = {}): Promise<ProviderTrust> {
  if (!deps.db && !configured()) return NO_TRUST;
  try {
    return await withTimeout(read(deps.db ?? adminDb(), slug));
  } catch (e) {
    console.error("provider trust read failed", e instanceof Error ? e.message : "unknown");
    return NO_TRUST;
  }
}

async function read(db: SupabaseClient, slug: string): Promise<ProviderTrust> {
  const { data: provider } = await db.from("opportunity_providers").select("id").eq("slug", slug).maybeSingle();
  if (!provider) return NO_TRUST;
  const providerId = String((provider as { id: unknown }).id);
  const [{ data: domains }, { data: programmes }] = await Promise.all([
    db.from("provider_domains").select("domain").eq("provider_id", providerId).eq("verification_state", "verified").order("domain"),
    db.from("opportunity_programmes").select("id").eq("provider_id", providerId).limit(500),
  ]);
  const programmeIds = ((programmes ?? []) as Array<{ id: string }>).map((p) => p.id);
  const { data: cycleRows } = programmeIds.length ? await db.from("opportunity_cycles").select("id, title").in("programme_id", programmeIds).order("title").limit(500) : { data: [] };
  const cycles = ((cycleRows ?? []) as Array<{ id: string; title: string }>).map((c) => ({ id: String(c.id), title: String(c.title) }));
  const { data: sourceRows } = cycles.length ? await db.from("opportunity_sources").select("id, status, last_checked_at").in("cycle_id", cycles.map((c) => c.id)).limit(1000) : { data: [] };
  const sources = (sourceRows ?? []) as SourceRowIn[];
  const { data: healthRows } = sources.length ? await db.from("source_health").select("source_id, health_state").in("source_id", sources.map((s) => s.id)) : { data: [] };
  return {
    known: true,
    domains: ((domains ?? []) as Array<{ domain: string }>).map((d) => d.domain),
    sources: summariseSources(sources, (healthRows ?? []) as HealthRowIn[]),
    cycles,
    correctionForm: true,
  };
}
