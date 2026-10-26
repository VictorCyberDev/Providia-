import type { SupabaseClient } from "@supabase/supabase-js";
import type { AdminStore } from "./admin-actions";

/** Service-role AdminStore. Server only; the caller has already passed the admin check. */
export function adminStore(db: SupabaseClient): AdminStore {
  const one = async <T,>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T | null> => {
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data as T | null) ?? null;
  };
  return {
    flag: (id) => one(db.from("source_fact_flags").select("flag_state").eq("id", id).maybeSingle()),
    domain: (id) => one(db.from("provider_domains").select("verification_state").eq("id", id).maybeSingle()),
    correction: (id) => one(db.from("source_corrections").select("state, cycle_id").eq("id", id).maybeSingle()),
    async applied(correctionId) {
      const { data, error } = await db.from("source_audit_log").select("id").eq("subject_type", "correction").eq("subject_id", String(correctionId)).eq("action", "applied").limit(1);
      if (error) throw new Error(error.message);
      return (data ?? []).length > 0;
    },
    ownership: (sourceId) => one(db.from("source_ownership").select("provider_id, relation").eq("source_id", sourceId).maybeSingle()),
    async rpc(fn, args) {
      const { data, error } = await db.rpc(fn, args);
      if (error) throw new Error(error.message);
      return data;
    },
  };
}
