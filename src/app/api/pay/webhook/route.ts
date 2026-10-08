import { confirmPayment, validSignature } from "@/lib/paystack";

/**
 * Paystack webhook (set in Paystack → Settings → API Keys & Webhooks: https://providia.app/api/pay/webhook).
 * Only signed events are accepted, and each payment is re-verified with Paystack before Plus is extended.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"))) return new Response("invalid", { status: 401 });
  const e = JSON.parse(raw) as { event?: string; data?: { reference?: string } };
  if (e.event === "charge.success" && e.data?.reference) await confirmPayment(e.data.reference);
  return new Response("ok");
}
