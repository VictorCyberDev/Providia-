import { createHmac, timingSafeEqual } from "node:crypto";
import { normaliseMessageId } from "@/lib/notify";

/**
 * Delivery signals from the email provider (Resend signs with Svix; Brevo calls with a bearer token we choose). Pure parsing + verification;
 * the route writes the result through the allowlisted RPC ambassador_notification_delivery_event.
 */
export type DeliveryState = "delayed" | "delivered" | "bounced" | "complained";
export interface DeliveryEvent { provider: "resend" | "brevo"; messageId: string; state: DeliveryState; at: string }

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Svix: signed content `${id}.${timestamp}.${body}`, HMAC-SHA256 with the base64 key after `whsec_`, header `v1,<sig> v1,<sig2>`. 5-minute tolerance. */
export function verifySvix(headers: { id: string | null; timestamp: string | null; signature: string | null }, rawBody: string, secret: string, nowMs = Date.now()): boolean {
  if (!headers.id || !headers.timestamp || !headers.signature || !secret) return false;
  const ts = Number(headers.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > 300) return false;
  const key = Buffer.from(secret.startsWith("whsec_") ? secret.slice(6) : secret, "base64");
  const expected = createHmac("sha256", key).update(`${headers.id}.${headers.timestamp}.${rawBody}`).digest("base64");
  return headers.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    return version === "v1" && typeof sig === "string" && safeEqual(sig, expected);
  });
}

export function bearerOk(authorization: string | null, secret: string | undefined): boolean {
  if (!secret || secret.length < 24) return false;
  return safeEqual(authorization ?? "", `Bearer ${secret}`);
}

export function parseResend(body: unknown): DeliveryEvent | null {
  const b = body as { type?: string; created_at?: string; data?: { email_id?: string } } | null;
  const id = normaliseMessageId(b?.data?.email_id);
  const map: Record<string, DeliveryState> = { "email.delivered": "delivered", "email.bounced": "bounced", "email.complained": "complained", "email.delivery_delayed": "delayed" };
  const state = b?.type ? map[b.type] : undefined;
  return id && state ? { provider: "resend", messageId: id, state, at: b?.created_at && !Number.isNaN(Date.parse(b.created_at)) ? new Date(b.created_at).toISOString() : new Date().toISOString() } : null;
}

export function parseBrevo(body: unknown): DeliveryEvent | null {
  const b = body as { event?: string; "message-id"?: string; messageId?: string; date?: string } | null;
  const id = normaliseMessageId(b?.["message-id"] ?? b?.messageId);
  const map: Record<string, DeliveryState> = { delivered: "delivered", hard_bounce: "bounced", soft_bounce: "bounced", blocked: "bounced", invalid_email: "bounced", spam: "complained", complaint: "complained", deferred: "delayed" };
  const state = b?.event ? map[b.event] : undefined;
  return id && state ? { provider: "brevo", messageId: id, state, at: new Date().toISOString() } : null;
}
