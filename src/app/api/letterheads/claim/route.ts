import { NG_LETTERHEADS } from "@/data/letterheads-ng";
import { GLOBAL_LETTERHEADS } from "@/data/letterheads-global";
import { planFromRequest } from "@/lib/plan-server";
import { userClient, SUPABASE_ON } from "@/lib/supabase/server";
import { all, publicLetterhead } from "@/lib/letterheads-server";

/**
 * Use an official letterhead on a letter. Plus: always. Free: up to 3 different letters a month
 * (counted on the server by claim_letterhead). Returns the full letterhead to save in the letter.
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  const b = (await request.json().catch(() => null)) as { id?: string; letterId?: string } | null;
  if (!b?.id || !b.letterId) return json(400, { reason: "bad-request" });
  if (!SUPABASE_ON) {
    const lh = [...NG_LETTERHEADS, ...GLOBAL_LETTERHEADS].find((l) => l.id === b.id);
    return lh ? json(200, { letterhead: lh }) : json(404, { reason: "not-found" });
  }
  const who = await planFromRequest(request);
  if (!who.signedIn || !who.token) return json(401, { reason: "signed-out" });
  const lh = (await all()).find((l) => l.id === b.id);
  if (!lh) return json(404, { reason: "not-found" });
  if (!who.plus && !who.admin) {
    const { data } = await userClient(who.token).rpc("claim_letterhead", { p_letter_id: b.letterId, p_letterhead_id: b.id, p_free_limit: 3 });
    const r = data as { ok?: boolean; reason?: string; used?: number; limit?: number } | null;
    if (!r?.ok) return json(402, { reason: r?.reason ?? "free-letterheads", used: r?.used ?? 3, limit: r?.limit ?? 3 });
    return json(200, { letterhead: publicLetterhead(lh), used: r.used, limit: r.limit });
  }
  return json(200, { letterhead: publicLetterhead(lh) });
}
