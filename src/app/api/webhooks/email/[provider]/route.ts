import { bearerOk, parseBrevo, parseResend, verifySvix } from "@/lib/partners/email-webhook";
import { backendReady, json } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

/**
 * POST /api/webhooks/email/resend   Svix-signed (RESEND_WEBHOOK_SECRET)
 * POST /api/webhooks/email/brevo    Authorization: Bearer BREVO_WEBHOOK_SECRET (min 24 chars)
 * Records delivered / bounced / complained / delayed against the ambassador notification that carries the provider message id.
 * Unsigned or wrongly signed calls answer 404 (the endpoint does not exist for them). Events for other mail (not ours) are acknowledged and ignored.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (provider !== "resend" && provider !== "brevo") return new Response("Not found", { status: 404 });
  const raw = await request.text();
  if (raw.length > 100_000) return json({ ok: false, error: "too_large" }, 413);
  const authentic =
    provider === "resend"
      ? verifySvix({ id: request.headers.get("svix-id"), timestamp: request.headers.get("svix-timestamp"), signature: request.headers.get("svix-signature") }, raw, process.env.RESEND_WEBHOOK_SECRET ?? "")
      : bearerOk(request.headers.get("authorization"), process.env.BREVO_WEBHOOK_SECRET);
  if (!authentic) return new Response("Not found", { status: 404 });
  if (!backendReady()) return json({ ok: false, error: "offline" }, 503);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, error: "bad_json" }, 400); }
  const event = provider === "resend" ? parseResend(body) : parseBrevo(body);
  if (!event) return json({ ok: true, matched: false });
  const matched = await call<boolean>(await partnersRpc(), "ambassador_notification_delivery_event", { p_provider: event.provider, p_message_id: event.messageId, p_state: event.state, p_at: event.at });
  return json({ ok: true, matched: Boolean(matched) });
}
