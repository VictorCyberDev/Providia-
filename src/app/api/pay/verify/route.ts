import { confirmPayment, PAYSTACK_ON } from "@/lib/paystack";
import { userFromRequest } from "@/lib/supabase/server";

/** Return page check: ?reference= → { ok }. Plus is applied here if the webhook hasn't arrived yet. */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!PAYSTACK_ON()) return Response.json({ reason: "off" }, { status: 503 });
  const who = await userFromRequest(request);
  if (!who) return Response.json({ reason: "signed-out" }, { status: 401 });
  const reference = new URL(request.url).searchParams.get("reference") ?? "";
  const r = await confirmPayment(reference, who.user.id);
  return Response.json(r, { status: r.ok ? 200 : 402, headers: { "Cache-Control": "no-store" } });
}
