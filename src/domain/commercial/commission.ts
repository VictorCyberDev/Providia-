/**
 * Commission rules. A commission exists only for a VERIFIED, UNREFUNDED payment attributed to a partner, once per (partner, payment).
 * Having Plus is never a reason for commission. A refund reverses it; paid commissions are flagged for clawback, never silently altered.
 */
export interface CommissionInput {
  partnerKind: "ambassador" | "creator" | "partner";
  partnerId: string;
  paymentReference: string;
  baseMinor: number;
  currency: string;
  rateBps: number;
  paymentVerified: boolean;
  refunded: boolean;
}
export type LedgerState = "held" | "approved" | "paid" | "reversed";
export interface LedgerRow { partner_kind: string; partner_id: string; payment_reference: string; base_minor: number; currency: string; rate_bps: number; amount_minor: number; state: LedgerState }

export function commissionFor(i: CommissionInput): LedgerRow | null {
  if (!i.paymentVerified || i.refunded || i.baseMinor <= 0 || i.rateBps <= 0) return null;
  return { partner_kind: i.partnerKind, partner_id: i.partnerId, payment_reference: i.paymentReference, base_minor: i.baseMinor, currency: i.currency.toUpperCase(), rate_bps: i.rateBps, amount_minor: Math.floor((i.baseMinor * i.rateBps) / 10_000), state: "held" };
}

/** Idempotent: applying the same payment twice returns the existing row unchanged. */
export function upsertLedger(existing: LedgerRow[], next: LedgerRow | null): LedgerRow[] {
  if (!next) return existing;
  return existing.some((r) => r.partner_kind === next.partner_kind && r.partner_id === next.partner_id && r.payment_reference === next.payment_reference) ? existing : [...existing, next];
}

export function reverseForRefund(rows: LedgerRow[], paymentReference: string): { rows: LedgerRow[]; clawback: LedgerRow[] } {
  const clawback: LedgerRow[] = [];
  const out = rows.map((r) => {
    if (r.payment_reference !== paymentReference || r.state === "reversed") return r;
    if (r.state === "paid") clawback.push(r);
    return { ...r, state: "reversed" as const };
  });
  return { rows: out, clawback };
}
