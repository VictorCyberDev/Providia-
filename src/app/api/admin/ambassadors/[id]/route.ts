import { requireAdmin, json, failure } from "@/lib/partners/http";
import { dashboardFor, overview } from "@/lib/partners/ambassadors";
import { partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * READ-ONLY "view as ambassador". Returns exactly what GET /api/partners/ambassadors returns to that ambassador (same functions, same
 * aggregate-only dashboard with small counts hidden). It does not sign in as them, carries no session for them, and has no mutating method.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const db = adminDb();
    const { data } = await db.from("ambassadors").select("user_id").eq("id", id).maybeSingle();
    if (!data) return json({ ok: false, error: "not_found" }, 404);
    const rpc = await partnersRpc();
    const o = await overview(rpc, data.user_id as string);
    const dashboard = o.applied && (o.status === "active" || o.status === "paused") ? await dashboardFor(rpc, data.user_id as string) : null;
    const safe = { ...o };
    delete safe.ambassadorId;
    await audit(db, a.admin.email, "view_as_ambassador", "ambassador", id);
    return json({ ok: true, readOnly: true, ...safe, dashboard });
  } catch (e) {
    return failure(e);
  }
}
