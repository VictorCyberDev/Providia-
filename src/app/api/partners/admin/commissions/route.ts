import { z } from "zod";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";
import { adminDb } from "@/lib/collector/db";
import { audit } from "@/lib/growth-os/jobs";

/**
 * Ambassador commission accounting. Money moves OUTSIDE this system; this records it against real evidence and reconciles the books.
 *   GET ?state=held|approved|paid|reversed   ledger rows (with the payment's real status), totals per state and currency, payouts, and the reconciliation findings
 *   POST {action:"approve"}        held -> approved, only while the payment is still a successful, unrefunded one
 *        {action:"payout_decide"}  approve or reject a payout request (a rejection needs a reason and releases its rows)
 *        {action:"payout_paid"}    record the REAL transfer reference; refuses if a refund changed the numbers since the request
 *        {action:"clawback_resolve"}  a refunded payment whose commission was ALREADY paid is "clawback owed" until the admin records how it was resolved (note required)
 * An ambassador commission cannot be marked paid any other way (database guard).
 */
export const dynamic = "force-dynamic";
const states = ["held", "approved", "paid", "reversed"] as const;
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), ids: z.array(z.number().int().positive()).min(1).max(200) }).strict(),
  z.object({ action: z.literal("payout_decide"), payoutId: z.string().uuid(), decision: z.enum(["approve", "reject"]), note: z.string().trim().max(500).optional() }).strict(),
  z.object({ action: z.literal("payout_paid"), payoutId: z.string().uuid(), transferReference: z.string().trim().regex(/^[A-Za-z0-9._:/-]{6,120}$/) }).strict(),
  z.object({ action: z.literal("clawback_resolve"), id: z.number().int().positive(), note: z.string().trim().min(10).max(500) }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const state = new URL(request.url).searchParams.get("state");
  if (state && !(states as readonly string[]).includes(state)) return json({ ok: false, error: "bad_status" }, 422);
  try {
    const rpc = await partnersRpc();
    const [ledger, payouts, reconciliation] = await Promise.all([call(rpc, "ambassador_admin_commissions", { p_state: state, p_limit: 300 }), call(rpc, "ambassador_admin_payouts", { p_status: null }), call(rpc, "ambassador_commission_reconciliation", {})]);
    return json({ ok: true, ...(ledger as object), payouts, reconciliation });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body, 4_096);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const rpc = await partnersRpc();
    const db = adminDb();
    if (d.action === "approve") {
      const result = await call(rpc, "ambassador_commission_approve", { p_ids: d.ids, p_actor: a.admin.email });
      await audit(db, a.admin.email, "commission_approved", "commission", d.ids.join(","));
      return json({ ok: true, result });
    }
    if (d.action === "payout_decide") {
      const result = await call(rpc, "ambassador_payout_decide", { p_id: d.payoutId, p_decision: d.decision, p_actor: a.admin.email, p_note: d.note ?? "" });
      await audit(db, a.admin.email, `payout_${d.decision}`, "ambassador_payout", d.payoutId);
      return json({ ok: true, result });
    }
    if (d.action === "clawback_resolve") {
      const result = await call(rpc, "ambassador_commission_clawback_resolve", { p_id: d.id, p_actor: a.admin.email, p_note: d.note });
      await audit(db, a.admin.email, "commission_clawback_resolved", "commission", String(d.id));
      return json({ ok: true, result });
    }
    const result = await call(rpc, "ambassador_payout_mark_paid", { p_id: d.payoutId, p_transfer_reference: d.transferReference, p_actor: a.admin.email });
    await audit(db, a.admin.email, "payout_paid", "ambassador_payout", d.payoutId, { transferReference: d.transferReference });
    return json({ ok: true, result });
  } catch (e) {
    return failure(e);
  }
}
