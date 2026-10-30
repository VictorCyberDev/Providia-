import type { SupabaseClient } from "@supabase/supabase-js";
import { commissionFor, reverseForRefund, type LedgerRow } from "@/domain/commercial/commission";
import { adminDb } from "@/lib/collector/db";

/**
 * Growth side effects of a VERIFIED payment. Best effort and idempotent: a failure here must never affect the payment itself.
 *  - records payment_verified against the Plus surface the buyer last clicked (within 7 days)
 *  - writes a commission-ledger row for a creator whose code is the buyer's referral on record, at the rate the admin set for that creator
 *    (ambassadors earn only if AMBASSADOR_COMMISSION_BPS is explicitly set; there is no default rate)
 */
export async function recordPaymentGrowth(reference: string, db: SupabaseClient = adminDb()): Promise<void> {
  try {
    const { data: pay } = await db.from("payments").select("user_id, amount_kobo, currency, status, refunded_at, price_version, commercial_market").eq("reference", reference).maybeSingle();
    if (!pay || pay.status !== "success" || pay.refunded_at) return;
    const userId = pay.user_id as string;
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const { data: click } = await db.from("plus_surface_events").select("surface, variant").eq("user_id", userId).eq("event", "upgrade_clicked").gte("at", since).order("at", { ascending: false }).limit(1).maybeSingle();
    const { count } = await db.from("plus_surface_events").select("*", { count: "exact", head: true }).eq("user_id", userId).eq("event", "payment_verified").eq("context", reference);
    if (!count) await db.from("plus_surface_events").insert({ surface: (click?.surface as string) ?? "direct_pricing", variant: (click?.variant as string) ?? null, event: "payment_verified", user_id: userId, context: reference, market: (pay.commercial_market as string | null) ?? null, currency: (pay.currency as string | null) ?? null, price_version: (pay.price_version as string | null) ?? null });

    const [{ data: touch }, { data: ra }] = await Promise.all([db.from("signup_attribution").select("first_ref, last_ref").eq("user_id", userId).maybeSingle(), db.from("referral_attributions").select("ambassador_id").eq("referred_id", userId).maybeSingle()]);
    const codes = [touch?.first_ref as string | null, touch?.last_ref as string | null].filter((x): x is string => Boolean(x));
    if (codes.length) {
      const { data: creator } = await db.from("creators").select("id, commission_bps, status").in("code", codes).eq("status", "active").limit(1).maybeSingle();
      if (creator && (creator.commission_bps as number) > 0) await ledger(db, { partnerKind: "creator", partnerId: creator.id as string, reference, pay, rateBps: creator.commission_bps as number });
    }
    const ambRate = Number(process.env.AMBASSADOR_COMMISSION_BPS || 0);
    if (ra?.ambassador_id && ambRate > 0) await ledger(db, { partnerKind: "ambassador", partnerId: ra.ambassador_id as string, reference, pay, rateBps: ambRate });
  } catch {
    /* growth bookkeeping never blocks a payment */
  }
}

async function ledger(db: SupabaseClient, o: { partnerKind: "creator" | "ambassador"; partnerId: string; reference: string; pay: { amount_kobo: unknown; currency: unknown }; rateBps: number }) {
  const row = commissionFor({ partnerKind: o.partnerKind, partnerId: o.partnerId, paymentReference: o.reference, baseMinor: Number(o.pay.amount_kobo), currency: String(o.pay.currency ?? "NGN"), rateBps: o.rateBps, paymentVerified: true, refunded: false });
  if (row) await db.from("commission_ledger").upsert(row, { onConflict: "partner_kind,partner_id,payment_reference", ignoreDuplicates: true });
}

/** A refund reverses held and approved commission for that payment; commission already paid is flagged on the admin queue for clawback. */
export async function reverseCommissionForRefund(reference: string, db: SupabaseClient = adminDb()): Promise<void> {
  try {
    const { data } = await db.from("commission_ledger").select("*").eq("payment_reference", reference);
    const rows = (data ?? []) as Array<LedgerRow & { id: number }>;
    const { clawback } = reverseForRefund(rows, reference);
    if (rows.length) await db.from("commission_ledger").update({ state: "reversed", updated_at: new Date().toISOString() }).eq("payment_reference", reference).neq("state", "reversed");
    for (const c of clawback) await db.from("admin_actions").insert({ kind: "commission_clawback", title: `Refunded payment ${reference}: commission already paid to ${c.partner_kind} ${c.partner_id}`, why: "A commission was paid for a payment that has since been refunded.", severity: "high", deep_link: "/admin/revenue/commissions", dedupe_key: `clawback:${reference}:${c.partner_id}` });
  } catch {
    /* best effort */
  }
}

/** checkout_started, attributed to the surface the buyer last clicked within 7 days (or direct pricing). Best effort. */
export async function recordCheckoutStarted(userId: string, q?: { market: string | null; currency: string; priceVersion: string }, db: SupabaseClient = adminDb()): Promise<void> {
  try {
    const { data: click } = await db.from("plus_surface_events").select("surface, variant").eq("user_id", userId).eq("event", "upgrade_clicked").gte("at", new Date(Date.now() - 7 * 86_400_000).toISOString()).order("at", { ascending: false }).limit(1).maybeSingle();
    await db.from("plus_surface_events").insert({ surface: (click?.surface as string) ?? "direct_pricing", variant: (click?.variant as string) ?? null, event: "checkout_started", user_id: userId, market: q?.market ?? null, currency: q?.currency ?? null, price_version: q?.priceVersion ?? null });
  } catch {
    /* never blocks checkout */
  }
}
