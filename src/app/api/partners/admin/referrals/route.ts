import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { reviewReferral } from "@/lib/referral/service";

/**
 * Admin (ADMIN_EMAILS) review of held referral accounts.
 * GET                                  the held queue (internal ids, reason, channel, campaign; no email or name)
 * POST { referredId, decision }        release | reject   (a person decides; the admin email is logged)
 */
export const dynamic = "force-dynamic";

const body = z.object({ referredId: z.string().uuid(), decision: z.enum(["release", "reject"]) }).strict();

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    return json({ ok: true, held: await call(await partnersRpc(), "referral_admin_held", { p_limit: 200 }) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body);
  if (!b.ok) return b.response;
  try {
    return json({ ok: true, result: await reviewReferral(await partnersRpc(), b.data.referredId, b.data.decision, a.admin.email) });
  } catch (e) {
    return failure(e);
  }
}
