import { confirmPayment, refundPayment, validSignature } from "@/lib/paystack";
import { settleSignedEvent } from "@/lib/payments/paystack-webhook-policy";

// Successful delivery is acknowledged only after a handled or terminal result.
// A temporary verification or database failure must leave Paystack free to retry.
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const raw = await request.text();
  if (!validSignature(raw, request.headers.get("x-paystack-signature"))) return new Response("invalid", { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new Response("bad body", { status: 400 });
  }
  const result = await settleSignedEvent(payload, { confirm: confirmPayment, refund: refundPayment });
  if (result === "retry") return new Response("temporarily unavailable", { status: 503, headers: { "Cache-Control": "no-store" } });
  if (result === "bad-event") return new Response("bad event", { status: 400 });
  return new Response("ok");
}
