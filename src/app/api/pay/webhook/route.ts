import { confirmPayment, refundPayment, validSignature } from "@/lib/paystack";

/**
 * Paystack webhook (set in Paystack → Settings → API Keys & Webhooks: https://providia.app/api/pay/webhook).
 * Only signed events are accepted, and each payment is re-verified with Paystack before Plus is extended.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"))) return new Response("invalid", { status: 401 });
  let e: { event?: string; data?: { reference?: string; transaction_reference?: string; transaction?: { reference?: string } } };
  try {
    e = JSON.parse(raw);
  } catch {
    return new Response("bad body", { status: 400 });
  }
  if (e.event === "charge.success" && e.data?.reference) await confirmPayment(e.data.reference);
  // Refunds carry the original transaction's reference.
  const refundRef = e.data?.transaction_reference ?? e.data?.transaction?.reference;
  if (e.event === "refund.processed" && refundRef) await refundPayment(refundRef);
  return new Response("ok");
}
