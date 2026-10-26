import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import type { CorrectionStore } from "./corrections";

/** Service-role store behind the public correction intake. Server only. */
export function correctionStore(db: SupabaseClient = adminDb()): CorrectionStore {
  return {
    async providerIdBySlug(slug) {
      const { data, error } = await db.from("opportunity_providers").select("id").eq("slug", slug).maybeSingle();
      if (error) throw new Error(error.message);
      return data ? String((data as { id: unknown }).id) : null;
    },
    async recentCountForProvider(providerId, sinceIso) {
      const { count, error } = await db.from("source_corrections").select("id", { count: "exact", head: true }).eq("provider_id", providerId).gte("created_at", sinceIso);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    async openClaims(providerId, cycleId, fact) {
      let q = db.from("source_corrections").select("claimed_value").eq("provider_id", providerId).eq("fact_key", fact).in("state", ["submitted", "under_review"]).order("created_at", { ascending: false }).limit(30);
      q = cycleId ? q.eq("cycle_id", cycleId) : q.is("cycle_id", null);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      return ((data ?? []) as Array<{ claimed_value: unknown }>).map((r) => r.claimed_value);
    },
    async submit(a) {
      const { error } = await db.rpc("source_submit_correction", {
        p_provider_id: a.providerId,
        p_cycle_id: a.cycleId,
        p_fact_key: a.fact,
        p_claimed_value: a.claimed,
        p_evidence_url: a.evidenceUrl,
        p_contact_id: null,
        p_note: a.note,
      });
      if (error) throw new Error(error.message);
    },
  };
}
