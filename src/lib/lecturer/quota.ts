import { adminDb } from "@/lib/collector/db";
import { userClient } from "@/lib/supabase/server";

/**
 * Plan-gated daily allowance for lecturer requests, on the existing ai_usage accounting (migration 0003).
 * Free: FREE_DAILY through the existing ai_take() RPC (the database clamps it to 20 a day, shared with the other AI features).
 * Plus: PLUS_DAILY, counted on the same ai_usage row. Plus only raises the NUMBER of AI messages; it never changes what is taught or true.
 * When the allowance is used up the lecturer still answers, deterministically from the lesson (see service.ts).
 */
export const FREE_DAILY = 15;
export const PLUS_DAILY = 60;

export interface QuotaResult {
  ok: boolean;
  used?: number;
  limit: number;
}
export interface QuotaPort {
  take(input: { userId: string; token: string; plus: boolean }): Promise<QuotaResult>;
}

const today = () => new Date().toISOString().slice(0, 10);

export const supabaseQuota: QuotaPort = {
  async take({ userId, token, plus }) {
    if (!plus) {
      const { data, error } = await userClient(token).rpc("ai_take", { p_limit: FREE_DAILY });
      const r = data as { ok?: boolean; used?: number; limit?: number } | null;
      if (error || !r) return { ok: false, limit: FREE_DAILY };
      return { ok: Boolean(r.ok), used: r.used, limit: r.limit ?? FREE_DAILY };
    }
    // Plus: the RPC clamps at 20, so count on the same row with the service role, with an optimistic check against races.
    const db = adminDb();
    const day = today();
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data: row } = await db.from("ai_usage").select("used").eq("user_id", userId).eq("day", day).maybeSingle();
      const used = (row?.used as number | undefined) ?? 0;
      if (used >= PLUS_DAILY) return { ok: false, used, limit: PLUS_DAILY };
      if (!row) {
        const { error } = await db.from("ai_usage").insert({ user_id: userId, day, used: 1 });
        if (!error) return { ok: true, used: 1, limit: PLUS_DAILY };
        continue;
      }
      const { data: upd } = await db.from("ai_usage").update({ used: used + 1 }).eq("user_id", userId).eq("day", day).eq("used", used).select("used");
      if (upd?.length) return { ok: true, used: used + 1, limit: PLUS_DAILY };
    }
    return { ok: false, limit: PLUS_DAILY };
  },
};
