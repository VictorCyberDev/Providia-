import type { SupabaseClient } from "@supabase/supabase-js";
import type { Opportunity } from "@/data/types";
import { adminDb } from "@/lib/collector/db";
import { loadCycleProvenance } from "./provenance-server";
import { buildPublicProvenance, type ChangeLogRow, type PublicProvenance } from "./public-provenance";

/**
 * Server-only loader for the public "Where this comes from" panel and change history.
 *
 * The listing record (src/data) is always the base. When the source network (service role, server side) has a cycle for the
 * listing, its per-fact sources, health and recorded changes are laid over it. Everything returned goes through
 * buildPublicProvenance, which drops internal fields, so nothing here can leak a flag reason, a reviewer note or a contact.
 *
 * No database configured, or a slow or failing read: the listing record alone is used and the panel says what it can and
 * cannot show ("not recorded"), never a default.
 */

export const LOAD_TIMEOUT_MS = 4000;

const configured = () => Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, reject) => { t = setTimeout(() => reject(new Error("provenance read timed out")), ms); })]).finally(() => clearTimeout(t!));
}

export async function loadPublicProvenance(opportunity: Opportunity, today: string, deps: { db?: SupabaseClient | null; countryName?: (c: string) => string } = {}): Promise<PublicProvenance> {
  const base = { opportunity, today, countryName: deps.countryName };
  if (!deps.db && !configured()) return buildPublicProvenance(base);
  try {
    const db = deps.db ?? adminDb();
    const slug = opportunity.domain?.legacySlug ?? opportunity.slug;
    const { data: cycle, error } = await withTimeout(Promise.resolve(db.from("opportunity_cycles").select("id").eq("legacy_slug", slug).maybeSingle()), LOAD_TIMEOUT_MS);
    if (error || !cycle) return buildPublicProvenance(base);
    const cycleId = String((cycle as { id: unknown }).id);
    const [network, log] = await withTimeout(
      Promise.all([
        loadCycleProvenance(cycleId, db),
        Promise.resolve(db.from("source_change_log").select("entry_type, fact_key, detail_type, materiality, old_value, new_value, occurred_at").eq("cycle_id", cycleId).order("occurred_at", { ascending: false }).limit(200)),
      ]),
      LOAD_TIMEOUT_MS,
    );
    return buildPublicProvenance({ ...base, network, changeRows: ((log.data ?? []) as ChangeLogRow[]) });
  } catch (e) {
    console.error("public provenance fell back to the listing record", e instanceof Error ? e.message : "unknown");
    return buildPublicProvenance(base);
  }
}
