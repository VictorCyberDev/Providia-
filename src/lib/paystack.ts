import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { PLUS } from "@/lib/company";
import { SITE_URL } from "@/lib/config";
import { emailOwner, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";

/**
 * Paystack checkout for Plus (server only). The student pays on Paystack's own page; Plus is switched on only
 * after Paystack confirms the payment (webhook or verify), never from the browser. Applying a payment is
 * idempotent: the first confirmation marks it applied, later ones do nothing.
 */
const API = "https://api.paystack.co";
const key = () => process.env.PAYSTACK_SECRET_KEY ?? "";
export const PAYSTACK_ON = () => key().startsWith("sk_");
export const DAYS_PER_MONTH = 30;
export const MONTH_OPTIONS = [1, 3, 12] as const;
export type Months = (typeof MONTH_OPTIONS)[number];

/** The only place a Plus price is computed: the server's fixed monthly price × an allowed number of months. */
export function checkoutAmountKobo(months: unknown): { months: Months; kobo: number } {
  const m: Months = (MONTH_OPTIONS as readonly unknown[]).includes(months) ? (months as Months) : 1;
  return { months: m, kobo: PLUS.priceNgn * m * 100 };
}

export const validReference = (r: string) => /^pv_[a-z0-9_]{6,40}$/.test(r);

async function call<T>(path: string, init?: RequestInit): Promise<T | null> {
  const res = await fetch(`${API}${path}`, { ...init, headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res) return null;
  return (await res.json().catch(() => null)) as T | null;
}

export async function startCheckout(user: { id: string; email: string }, requested: unknown): Promise<{ url: string; reference: string } | null> {
  const reference = `pv_${Date.now().toString(36)}_${randomBytes(5).toString("hex")}`;
  const { months, kobo: amount } = checkoutAmountKobo(requested);
  const { error } = await adminDb().from("payments").insert({ user_id: user.id, provider: "paystack", reference, amount_kobo: amount, status: "pending", months, currency: "NGN" });
  if (error) return null;
  const r = await call<{ status: boolean; data?: { authorization_url: string } }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: user.email,
      amount,
      currency: "NGN",
      reference,
      callback_url: `${SITE_URL}/app/plan/return`,
      metadata: { user_id: user.id, months, product: "providia_plus", cancel_action: `${SITE_URL}/app/plan` },
    }),
  });
  if (!r?.status || !r.data?.authorization_url) {
    await adminDb().from("payments").update({ status: "failed" }).eq("reference", reference);
    return null;
  }
  return { url: r.data.authorization_url, reference };
}

/** Paystack signs each webhook body with HMAC-SHA512 using the secret key (header x-paystack-signature). */
export function validSignature(raw: string, signature: string | null, secret = key()): boolean {
  if (!signature || !secret.startsWith("sk_")) return false;
  const want = Buffer.from(createHmac("sha512", secret).update(raw).digest("hex"));
  const got = Buffer.from(signature);
  return want.length === got.length && timingSafeEqual(want, got);
}

type Txn = { status: string; reference: string; amount: number; currency: string; channel?: string; paid_at?: string; customer?: { email?: string } };

/**
 * Confirms a payment with Paystack and, if it succeeded and matches what we asked for, extends Plus once.
 * Returns the outcome for the caller (webhook or the return page).
 */
export async function confirmPayment(reference: string, expectUser?: string): Promise<{ ok: boolean; reason?: string; plusUntil?: string | null }> {
  if (!validReference(reference)) return { ok: false, reason: "bad-reference" };
  const db = adminDb();
  const { data: row } = await db.from("payments").select("user_id, amount_kobo, months, status, applied_at, refunded_at").eq("reference", reference).maybeSingle();
  if (!row) return { ok: false, reason: "unknown" };
  if (expectUser && row.user_id !== expectUser) return { ok: false, reason: "not-yours" };
  if (row.refunded_at) return { ok: false, reason: "refunded" };
  if (row.applied_at) return { ok: true };
  const v = await call<{ status: boolean; data?: Txn }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  const t = v?.data;
  if (!v?.status || !t) return { ok: false, reason: "unverified" };
  if (t.status === "reversed") {
    await refundPayment(reference);
    return { ok: false, reason: "reversed" };
  }
  if (t.status !== "success") {
    await db.from("payments").update({ status: t.status }).eq("reference", reference).is("applied_at", null);
    return { ok: false, reason: t.status };
  }
  if (t.amount !== row.amount_kobo || t.currency !== "NGN") {
    await db.from("payments").update({ status: "mismatch" }).eq("reference", reference);
    await emailOwner("Paystack amount mismatch", [["Reference", reference], ["Expected (kobo)", String(row.amount_kobo)], ["Paid", `${t.amount} ${t.currency}`]]);
    return { ok: false, reason: "mismatch" };
  }
  // Claim the payment exactly once.
  const { data: claimed } = await db
    .from("payments")
    .update({ status: "success", paid_at: t.paid_at ?? new Date().toISOString(), channel: t.channel ?? null, applied_at: new Date().toISOString() })
    .eq("reference", reference)
    .is("applied_at", null)
    .select("user_id, months");
  if (!claimed?.length) return { ok: true };
  const { data: until, error: grantError } = await db.rpc("grant_paid_plus", { p_user: row.user_id, p_days: DAYS_PER_MONTH * (row.months as number) });
  if (grantError) {
    // Release the claim so the next webhook or verify retries, and tell the owner.
    await db.from("payments").update({ applied_at: null }).eq("reference", reference);
    await emailOwner("Plus payment received but not applied", [["Reference", reference], ["Error", grantError.message]]).catch(() => false);
    return { ok: false, reason: "apply-failed" };
  }
  const naira = `₦${(row.amount_kobo / 100).toLocaleString("en-NG")}`;
  const end = until ? new Date(until as string).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "";
  if (t.customer?.email)
    await sendEmail({
      from: "Providia <billing@providia.app>",
      to: t.customer.email,
      subject: "Your Providia Plus receipt",
      html: emailHtml(
        "Thank you, Plus is on",
        `<p style="margin:0 0 12px">We received ${escapeHtml(naira)} for ${row.months} month${row.months === 1 ? "" : "s"} of Providia Plus.${end ? ` Plus is active until <b>${escapeHtml(end)}</b>.` : ""}</p><p style="margin:0 0 12px;color:#4b5563">Reference: ${escapeHtml(reference)}</p><p style="margin:0"><a href="${SITE_URL}/app/plan" style="color:#0b5d3b">Manage your plan</a></p>`,
        "Paid securely through Paystack. Plus doesn’t renew automatically; you’ll get a reminder before it ends.",
      ),
    }).catch(() => false);
  await emailOwner("New Plus payment", [["Amount", naira], ["Months", String(row.months)], ["Reference", reference], ["Channel", t.channel ?? ""]]).catch(() => false);
  return { ok: true, plusUntil: (until as string) ?? null };
}

/**
 * Refund or reversal (signed webhook "refund.processed" / reversed transaction): marks the payment refunded once and
 * takes back the Plus days it added. Never touches Plus that has no end date.
 */
export async function refundPayment(reference: string): Promise<{ ok: boolean; reason?: string }> {
  if (!validReference(reference)) return { ok: false, reason: "bad-reference" };
  const db = adminDb();
  const { data: rows } = await db
    .from("payments")
    .update({ status: "refunded", refunded_at: new Date().toISOString() })
    .eq("reference", reference)
    .is("refunded_at", null)
    .select("user_id, months, applied_at, amount_kobo");
  const row = rows?.[0];
  if (!row) return { ok: true }; // unknown or already handled
  if (row.applied_at) await db.rpc("revoke_paid_plus", { p_user: row.user_id, p_days: DAYS_PER_MONTH * (row.months as number) });
  await emailOwner("Plus payment refunded", [["Reference", reference], ["Amount", `₦${(row.amount_kobo / 100).toLocaleString("en-NG")}`], ["Plus days removed", row.applied_at ? String(DAYS_PER_MONTH * row.months) : "none (not applied)"]]).catch(() => false);
  return { ok: true };
}
