import { asMonths, formatMoney, type Quote } from "@/domain/pricing/pricing";
import { paystackCurrencies } from "@/lib/payments/provider";
import { recordPaymentGrowth, reverseCommissionForRefund } from "@/lib/growth-os/revenue";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { PLUS } from "@/lib/company";
import { SITE_URL } from "@/lib/config";
import { checkoutOpen } from "@/lib/payments";
import { emailOwner, emailHtml, escapeHtml, sendEmail } from "@/lib/notify";

/**
 * Paystack checkout for Plus (server only). The student pays on Paystack's own page; Plus is switched on only
 * after Paystack confirms the payment (webhook or verify), never from the browser. Applying a payment is
 * idempotent: the first confirmation marks it applied, later ones do nothing.
 */
const API = "https://api.paystack.co";
const key = () => process.env.PAYSTACK_SECRET_KEY ?? "";
/** The checkout gate (see src/lib/payments.ts): a live key, or a test key outside production. Public copy uses paymentsLive() instead. */
export const PAYSTACK_ON = () => checkoutOpen();
export const MONTH_OPTIONS = PLUS.monthOptions;
export type Months = (typeof MONTH_OPTIONS)[number];

/** @deprecated Legacy naira-only computation, kept for old tests. Checkout prices come from the price book (src/domain/pricing/pricing.ts). */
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

export async function startCheckout(user: { id: string; email: string }, requested: unknown, q: Quote): Promise<{ url: string; reference: string } | null> {
  const reference = `pv_${Date.now().toString(36)}_${randomBytes(5).toString("hex")}`;
  const months = asMonths(requested);
  const amount = q.amountsMinor[months];
  // Defence in depth: the provider must be able to charge this currency, whatever the price book says.
  if (q.provider !== "paystack" || !paystackCurrencies().includes(q.currency)) return null;
  const { error } = await adminDb().from("payments").insert({ user_id: user.id, provider: "paystack", reference, amount_kobo: amount, amount_minor: amount, status: "pending", months, currency: q.currency, price_version: q.priceVersion, commercial_market: q.market });
  if (error) return null;
  const r = await call<{ status: boolean; data?: { authorization_url: string } }>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: user.email,
      amount,
      currency: q.currency,
      reference,
      callback_url: `${SITE_URL}/app/plan/return`,
      metadata: { user_id: user.id, months, product: "providia_plus", price_version: q.priceVersion, market: q.market, cancel_action: `${SITE_URL}/app/plan` },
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

export type Txn = { status: string; reference: string; amount: number; currency: string; channel?: string; paid_at?: string; customer?: { email?: string } };

/**
 * Confirms a payment with Paystack and, if it succeeded and matches what we asked for, extends Plus once.
 * Returns the outcome for the caller (webhook or the return page).
 */
/**
 * What to do with Paystack's answer for one of our payments. Pure, so every outcome is unit-tested.
 * Only "apply" can grant Plus: success + exact amount (kobo) + NGN + the same reference.
 */
export type Verdict =
  | { kind: "apply" }
  | { kind: "refund" }
  | { kind: "record"; status: string }
  | { kind: "mismatch"; reason: "amount-mismatch" | "currency-mismatch" }
  | { kind: "unverified" };

export function verdict(expected: { reference: string; amountKobo: number; currency: string }, txn: Txn | null | undefined, allowedCurrencies: readonly string[] = ["NGN"]): Verdict {
  if (!txn || txn.reference !== expected.reference) return { kind: "unverified" };
  if (txn.status === "reversed") return { kind: "refund" };
  if (txn.status !== "success") return { kind: "record", status: String(txn.status).slice(0, 20) };
  if (!allowedCurrencies.includes(txn.currency) || txn.currency !== expected.currency) return { kind: "mismatch", reason: "currency-mismatch" };
  if (txn.amount !== expected.amountKobo) return { kind: "mismatch", reason: "amount-mismatch" };
  return { kind: "apply" };
}

export async function confirmPayment(reference: string, expectUser?: string): Promise<{ ok: boolean; reason?: string; plusUntil?: string | null }> {
  if (!validReference(reference)) return { ok: false, reason: "bad-reference" };
  const db = adminDb();
  const { data: row, error: readError } = await db.from("payments").select("user_id, amount_kobo, months, currency, applied_at, refunded_at").eq("reference", reference).maybeSingle();
  if (readError) return { ok: false, reason: "read-failed" };
  if (!row) return { ok: false, reason: "unknown" };
  if (expectUser && row.user_id !== expectUser) return { ok: false, reason: "not-yours" };
  if (row.refunded_at) return { ok: false, reason: "refunded" };
  if (row.applied_at) return { ok: true };

  // Independent check with Paystack. Returning from checkout, or a webhook body, is never enough on its own.
  const v = await call<{ status: boolean; data?: Txn }>(`/transaction/verify/${encodeURIComponent(reference)}`);
  const t = v?.status ? v.data : null;
  const d = verdict({ reference, amountKobo: row.amount_kobo as number, currency: row.currency as string }, t, paystackCurrencies());
  if (d.kind === "unverified" || !t) return { ok: false, reason: "unverified" };
  if (d.kind === "refund") {
    const refund = await refundPayment(reference);
    return { ok: false, reason: refund.ok ? "reversed" : refund.reason ?? "refund-failed" };
  }
  if (d.kind === "record") {
    // failed / abandoned / pending / ongoing etc.: recorded, nothing granted.
    const { error } = await db.from("payments").update({ status: d.status }).eq("reference", reference).is("applied_at", null).is("refunded_at", null);
    return { ok: false, reason: error ? "record-failed" : d.status };
  }
  if (d.kind === "mismatch") {
    const { error } = await db.from("payments").update({ status: "mismatch" }).eq("reference", reference).is("applied_at", null);
    if (error) return { ok: false, reason: "record-failed" };
    await emailOwner(`Paystack ${d.reason.replace("-", " ")}`, [["Reference", reference], ["Expected", `${row.amount_kobo} kobo ${row.currency}`], ["Paystack says", `${t.amount} kobo ${t.currency}`]]).catch(() => false);
    return { ok: false, reason: d.reason };
  }

  // Apply once, atomically, in the database (records this payment's own Plus window; see 0016_paystack.sql).
  const { data: until, error } = await db.rpc("apply_paystack_payment", { p_reference: reference, p_paid_at: t.paid_at ?? null, p_channel: t.channel ?? null });
  if (error) {
    await emailOwner("Plus payment verified but not applied", [["Reference", reference], ["Error", error.message.slice(0, 200)]]).catch(() => false);
    return { ok: false, reason: "apply-failed" };
  }
  if (!until) return { ok: true }; // already applied by the webhook or the return page
  await recordPaymentGrowth(reference, db);

  const paid = formatMoney(Number(row.amount_kobo), String(row.currency));
  const end = new Date(until as string).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  if (t.customer?.email)
    await sendEmail({
      from: "Providia <billing@providia.app>",
      to: t.customer.email,
      subject: "Your Providia Plus receipt",
      html: emailHtml(
        "Thank you, Plus is on",
        `<p style="margin:0 0 12px">We received ${escapeHtml(paid)} for ${row.months} month${row.months === 1 ? "" : "s"} of Providia Plus. Your paid Plus runs until <b>${escapeHtml(end)}</b>.</p><p style="margin:0 0 12px;color:#4b5563">Reference: ${escapeHtml(reference)}</p><p style="margin:0"><a href="${SITE_URL}/app/plan" style="color:#0b5d3b">Manage your plan</a></p>`,
        "Paid securely through Paystack. Plus doesn’t renew automatically.",
      ),
    }).catch(() => false);
  await emailOwner("New Plus payment", [["Amount", paid], ["Months", String(row.months)], ["Reference", reference], ["Channel", t.channel ?? ""]]).catch(() => false);
  return { ok: true, plusUntil: until as string };
}

/**
 * Refund or reversal: removes this payment's own Plus window, once (0016_paystack.sql recomputes the person's other
 * payments). Trial, referral and admin Plus are never touched.
 */
export async function refundPayment(reference: string): Promise<{ ok: boolean; reason?: string }> {
  if (!validReference(reference)) return { ok: false, reason: "bad-reference" };
  const db = adminDb();
  const { data: first, error } = await db.rpc("refund_paystack_payment", { p_reference: reference });
  if (error) return { ok: false, reason: "refund-failed" };
  if (first) await reverseCommissionForRefund(reference, db);
  if (first) await emailOwner("Plus payment refunded", [["Reference", reference], ["Effect", "This payment’s Plus time was removed; other payments are unchanged"]]).catch(() => false);
  return { ok: true };
}
