import { failure, json, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * GET the complete review record of one application for the admin review page: the application, the audit history, every email obligation
 * with its provider and delivery state, information requests, possible duplicate identities and the provisioning state. Admin only.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const detail = await call(await partnersRpc(), "ambassador_admin_detail", { p_id: id });
    await audit(adminDb(), a.admin.email, "view_ambassador_application", "ambassador", id);
    return json({ ok: true, detail });
  } catch (e) {
    return failure(e);
  }
}
