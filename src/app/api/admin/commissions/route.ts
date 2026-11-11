import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";

export const dynamic = "force-dynamic";

/** Commission ledger. A paid transition requires external payout evidence; reversed rows remain final. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { data } = await g.db.from("commission_ledger").select("id, partner_kind, partner_id, payment_reference, base_minor, currency, rate_bps, amount_minor, state, payout_reference, paid_at, paid_by, created_at, updated_at").order("created_at", { ascending: false }).limit(300);
  const totals: Record<string, number> = {};
  for (const r of data ?? []) if (r.state !== "reversed") totals[`${r.state}:${r.currency}`] = (totals[`${r.state}:${r.currency}`] ?? 0) + (r.amount_minor as number);
  return Response.json({ rows: data ?? [], totals }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as { id?: number; to?: string; payoutReference?: string } | null;
  if (!b || !Number.isInteger(b.id) || !["approved", "paid"].includes(b.to ?? "")) return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });
  const payoutReference = typeof b.payoutReference === "string" ? b.payoutReference.trim() : "";
  if (b.to === "paid" && (payoutReference.length < 6 || payoutReference.length > 120 || !/^[A-Za-z0-9._:/-]+$/.test(payoutReference))) {
    return Response.json({ reason: "payout-reference-required" }, { status: 400, headers: noStore });
  }
  const from = b.to === "approved" ? ["held"] : ["approved"];
  const now = new Date().toISOString();
  const patch = b.to === "paid" ? { state: "paid", payout_reference: payoutReference, paid_at: now, paid_by: g.userId ?? "admin", updated_at: now } : { state: "approved", updated_at: now };
  const { data, error } = await g.db.from("commission_ledger").update(patch).eq("id", b.id as number).in("state", from).select("id, state, payout_reference, paid_at");
  if (error?.message?.includes("payout_required")) return Response.json({ reason: "use-payout-flow" }, { status: 409, headers: noStore });   // ambassador commissions are paid only through a payout (0139)
  if (error) return Response.json({ reason: error.code === "23505" ? "payout-reference-conflict" : "update-failed" }, { status: error.code === "23505" ? 409 : 503, headers: noStore });
  if (!data?.length) return Response.json({ reason: "invalid-transition" }, { status: 409, headers: noStore });
  await audit(g.db, g.userId ?? "admin", `commission_${b.to}`, "commission", String(b.id));
  return Response.json({ ok: true, row: data[0] }, { headers: noStore });
}
