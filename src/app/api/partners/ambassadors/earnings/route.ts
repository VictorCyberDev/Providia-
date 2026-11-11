import { z } from "zod";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

/**
 * The signed-in ambassador's OWN earnings. Never takes an id: the ambassador is the session user.
 *   GET   balances per currency (held / approved / paid / reversed / available to request), the policy in force, recent commissions (payment references masked), payout history
 *   POST  {currency?}  request a payout of the whole available approved balance. Allowed only for an active ambassador at an earning level, above the policy minimum,
 *         with no payout already open. The money moves outside Providia; the admin records the real transfer reference.
 */
export const dynamic = "force-dynamic";
const request_ = z.object({ currency: z.string().regex(/^[A-Za-z]{3}$/).optional() }).strict();

export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    return json({ ok: true, earnings: await call(await partnersRpc(), "ambassador_earnings", { p_user: who.user.id }) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, request_, 512);
  if (!b.ok) return b.response;
  try {
    const result = await call(await partnersRpc(), "ambassador_payout_request", { p_user: who.user.id, p_currency: b.data.currency ?? "NGN" });
    return json({ ok: true, result }, 201);
  } catch (e) {
    return failure(e);
  }
}
