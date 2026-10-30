import { PAYSTACK_ON, startCheckout } from "@/lib/paystack";
import { userFromRequest } from "@/lib/supabase/server";
import { recordCheckoutStarted } from "@/lib/growth-os/revenue";
import { checkoutGuard } from "@/domain/pricing/pricing";
import { quoteFor } from "@/lib/pricing/server";

/**
 * Starts a Plus checkout: { months: 1 | 3 | 12, priceVersion?, currency? } → { url } to redirect to.
 * Only the number of months (and, optionally, what the page showed) comes from the browser. The price, currency and provider are quoted
 * again here from the server-side price book. If the page's price version or currency differs from the fresh quote, nothing is charged.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!PAYSTACK_ON()) return Response.json({ reason: "off" }, { status: 503 });
  const who = await userFromRequest(request);
  if (!who?.user.email) return Response.json({ reason: "signed-out" }, { status: 401 });
  const b = (await request.json().catch(() => ({}))) as { months?: unknown; priceVersion?: unknown; currency?: unknown };
  const q = await quoteFor(who.user.id);
  const g = checkoutGuard(q, { priceVersion: b.priceVersion, currency: b.currency });
  if (!g.ok || !q) return Response.json({ reason: g.ok ? "no_price" : g.reason }, { status: g.ok ? 503 : 409, headers: { "Cache-Control": "no-store" } });
  const r = await startCheckout({ id: who.user.id, email: who.user.email }, b.months, q);
  if (r) await recordCheckoutStarted(who.user.id, q);
  return r ? Response.json({ ...r, currency: q.currency }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ reason: "busy" }, { status: 502 });
}
