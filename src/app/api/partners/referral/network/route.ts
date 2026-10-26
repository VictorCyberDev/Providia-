import { failure, json, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";
import { requestNetworkHash } from "@/lib/referral/network";
import { recordNetwork } from "@/lib/referral/service";

/**
 * POST /api/partners/referral/network
 * Called best-effort by a small client component while a brand-new account is on the sign-up screens. It records the keyed one-way network
 * code of THIS request against the signed-in account's own referral attribution (same construction as the free-trial check). The address is
 * never stored. The database ignores it unless the account was attributed to an inviter, is under 24 hours old, and has no code yet.
 * The response never says whether the account was held (that would teach an abuser what to avoid).
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    await recordNetwork(await partnersRpc(), who.user.id, requestNetworkHash(request.headers));
    return json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
