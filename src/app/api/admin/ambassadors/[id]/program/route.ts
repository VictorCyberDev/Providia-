import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

export const dynamic = "force-dynamic";

async function ambassadorUserId(id: string) {
  const { data } = await adminDb().from("ambassadors").select("user_id").eq("id", id).maybeSingle();
  return data?.user_id ?? null;
}

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if ("error" in admin) return admin.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_request" }, 400);
  try {
    const userId = await ambassadorUserId(id);
    if (!userId) return json({ ok: false, error: "not_found" }, 404);
    const program = await call(await partnersRpc(), "ambassador_program_profile", { p_user: userId });
    return json({ ok: true, readOnly: true, program });
  } catch (e) {
    return failure(e);
  }
}

const ReviewMission = z.object({
  missionId: z.string().uuid(),
  decision: z.enum(["verified", "rejected"]),
  note: z.string().trim().max(500).optional().default(""),
});

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin(request);
  if ("error" in admin) return admin.error;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ ok: false, error: "bad_request" }, 400);
  const body = await readBody(request, ReviewMission, 4_096);
  if (!body.ok) return body.response;
  try {
    const userId = await ambassadorUserId(id);
    if (!userId) return json({ ok: false, error: "not_found" }, 404);
    await call(await partnersRpc(), "ambassador_mission_review", {
      p_mission: body.data.missionId,
      p_decision: body.data.decision,
      p_actor: admin.admin.email,
      p_note: body.data.note,
    });
    const program = await call(await partnersRpc(), "ambassador_program_profile", { p_user: userId });
    return json({ ok: true, program });
  } catch (e) {
    return failure(e);
  }
}
