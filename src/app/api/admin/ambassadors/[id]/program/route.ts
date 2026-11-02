import { adminDb } from "@/lib/collector/db";
import { failure, json, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if ("error" in admin) return admin.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const { data } = await adminDb().from("ambassadors").select("user_id").eq("id", id).maybeSingle();
    if (!data) return json({ ok: false, error: "not_found" }, 404);
    const program = await call(await partnersRpc(), "ambassador_program_profile", { p_user: data.user_id });
    return json({ ok: true, readOnly: true, program });
  } catch (e) {
    return failure(e);
  }
}
