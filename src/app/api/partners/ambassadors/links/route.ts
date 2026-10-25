import { z } from "zod";
import { SITE_URL } from "@/lib/config";
import { inviteUrl } from "@/domain/partners/attribution";
import { createAmbassadorLink } from "@/lib/partners/ambassadors";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";

/** POST /api/partners/ambassadors/links { campaign, channel? }: a tracked link for an ACTIVE ambassador and a LIVE campaign (enforced in SQL). */
export const dynamic = "force-dynamic";

const body = z.object({ campaign: z.string().min(1).max(60), channel: z.string().max(40).optional() }).strict();

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, body);
  if (!b.ok) return b.response;
  try {
    const r = await createAmbassadorLink(await partnersRpc(), who.user.id, b.data);
    if (!r.ok) return json({ ok: false, error: r.error }, 422);
    return json({ ok: true, code: r.code, created: r.created, url: inviteUrl(SITE_URL, r.code) });
  } catch (e) {
    return failure(e);
  }
}
