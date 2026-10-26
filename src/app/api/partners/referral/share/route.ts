import { z } from "zod";
import { SITE_URL } from "@/lib/config";
import { inviteUrl, shareUrl } from "@/domain/partners/attribution";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { serverShareDeps } from "@/lib/referral/catalogue";
import { createShare, revokeShare } from "@/lib/referral/shares";

/**
 * POST   /api/partners/referral/share  { moment, values, fields?, channel?, campaign? }  -> a privacy-safe share link with its own tracked invite link
 * DELETE /api/partners/referral/share  { token }                                          -> revoke it (and its tracked link)
 * `values` may contain only the allow-listed keys of the moment; private result keys travel only when listed in `fields`. No free text exists.
 */
export const dynamic = "force-dynamic";

const create = z.object({
  moment: z.string().max(40),
  values: z.record(z.string().max(40), z.unknown()),
  fields: z.array(z.string().max(20)).max(3).optional(),
  channel: z.string().max(40).optional(),
  campaign: z.string().max(60).optional(),
}).strict();
const revoke = z.object({ token: z.string().regex(/^[a-f0-9]{20}$/) }).strict();

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, create);
  if (!b.ok) return b.response;
  try {
    const r = await createShare(await partnersRpc(), serverShareDeps(), who.user.id, b.data);
    if (!r.ok) return json({ ok: false, error: r.error, detail: r.detail }, r.error === "claim_unverified" ? 409 : 422);
    return json({ ok: true, token: r.token, url: shareUrl(SITE_URL, r.token), inviteUrl: inviteUrl(SITE_URL, r.linkCode) });
  } catch (e) {
    return failure(e);
  }
}

export async function DELETE(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, revoke);
  if (!b.ok) return b.response;
  try {
    const ok = await revokeShare(await partnersRpc(), who.user.id, b.data.token);
    return json({ ok }, ok ? 200 : 404);
  } catch (e) {
    return failure(e);
  }
}
