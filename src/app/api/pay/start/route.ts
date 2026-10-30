import { PAYSTACK_ON, startCheckout } from "@/lib/paystack";
import { userFromRequest } from "@/lib/supabase/server";
import { recordCheckoutStarted } from "@/lib/growth-os/revenue";

/** Starts a Paystack checkout for Plus: { months: 1 | 3 | 12 } → { url } to redirect to. */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!PAYSTACK_ON()) return Response.json({ reason: "off" }, { status: 503 });
  const who = await userFromRequest(request);
  if (!who?.user.email) return Response.json({ reason: "signed-out" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { months?: unknown };
  // Only the number of months comes from the browser; the price is computed on the server (checkoutAmountKobo).
  const r = await startCheckout({ id: who.user.id, email: who.user.email }, b.months);
  if (r) await recordCheckoutStarted(who.user.id);
  return r ? Response.json(r, { headers: { "Cache-Control": "no-store" } }) : Response.json({ reason: "busy" }, { status: 502 });
}
