import { z } from "zod";
import { SITE_URL } from "@/lib/config";
import { inviteUrl } from "@/domain/partners/attribution";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { createTrackedLink } from "@/lib/referral/service";

/**
 * POST /api/partners/referral/links  { moment?, channel?, campaign? }
 * Creates (or returns) the signed-in member's tracked invite link for a channel. The owner is the session user, never a body field.
 */
export const dynamic = "force-dynamic";

const body = z.object({ moment: z.string().max(40).optional(), channel: z.string().max(40).optional(), campaign: z.string().max(60).optional() }).strict();

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, body);
  if (!b.ok) return b.response;
  try {
    const r = await createTrackedLink(await partnersRpc(), who.user.id, b.data);
    if (!r.ok) return json({ ok: false, error: r.error }, 422);
    return json({ ok: true, code: r.code, created: r.created, url: inviteUrl(SITE_URL, r.code) });
  } catch (e) {
    return failure(e);
  }
}
