/**
 * Commercial truth: Plus ACCESS is not PAYMENT.
 *
 * Access comes from the profile (plan / plus_until / plus_source / paid_until, the same fields is_plus() reads). Money comes from the
 * payments table. This module derives, for one person, what they can use, why, and whether verified money actually changed hands.
 * It is pure: no I/O, so the rules are tested without a database.
 *
 * Rules that must not drift:
 *  - personallyPaid is true only when a successful, unrefunded payment exists for that person. Access alone never makes it true.
 *  - A paid_until in the future with no matching verified payment is LEGACY_UNKNOWN, not a payment.
 *  - Trial, admin, referral, ambassador, creator and promotion access are never "paid".
 *  - institution_sponsored is a source for a person whose seat is paid by an organisation; sponsoredPaid stays false until a deal ledger exists.
 */
export type EntitlementSource =
  | "verified_payment"
  | "institution_sponsored"
  | "referral_reward"
  | "ambassador_reward"
  | "creator_reward"
  | "trial"
  | "promotion"
  | "admin_grant"
  | "legacy_unknown"
  | "none";

export type EntitlementStatus = "active" | "expired" | "none";

export interface ProfileFacts {
  plan: string | null;
  plus_until: string | null;
  plus_source: string | null;
  paid_until: string | null;
}

export interface PaymentFact {
  status: string;
  amount_kobo: number | null;
  currency: string | null;
  paid_at: string | null;
  refunded_at: string | null;
}

export interface CommercialState {
  accessPlan: "plus" | "free";
  entitlementSource: EntitlementSource;
  entitlementStatus: EntitlementStatus;
  /** True only with at least one successful, unrefunded payment on record. */
  personallyPaid: boolean;
  sponsoredPaid: boolean;
  verifiedPayments: number;
  refundedPayments: number;
  /** Lifetime verified revenue in the smallest currency unit, per currency. Refunded payments are excluded. */
  verifiedRevenueMinor: Record<string, number>;
  latestPaymentAt: string | null;
  /** null with an active admin/indefinite grant means "no end date". */
  currentExpiry: string | null;
  indefinite: boolean;
}

const SOURCE_BY_PLUS_SOURCE: Record<string, EntitlementSource> = {
  admin: "admin_grant",
  trial: "trial",
  referral: "referral_reward",
  ambassador: "ambassador_reward",
  creator: "creator_reward",
  promo: "promotion",
  promotion: "promotion",
  sponsored: "institution_sponsored",
  institution: "institution_sponsored",
};

const isVerified = (p: PaymentFact) => p.status === "success" && !p.refunded_at;
const future = (iso: string | null, now: Date) => Boolean(iso) && Date.parse(iso as string) > now.getTime();

export function commercialState(profile: ProfileFacts | null | undefined, payments: PaymentFact[], now: Date = new Date()): CommercialState {
  const verified = payments.filter(isVerified);
  const refunded = payments.filter((p) => p.status === "success" && p.refunded_at);
  const revenue: Record<string, number> = {};
  for (const p of verified) {
    const cur = (p.currency ?? "NGN").toUpperCase();
    revenue[cur] = (revenue[cur] ?? 0) + (p.amount_kobo ?? 0);
  }
  const latest = verified.map((p) => p.paid_at).filter((x): x is string => Boolean(x)).sort().at(-1) ?? null;
  const hasVerified = verified.length > 0;

  const base = {
    personallyPaid: hasVerified,
    sponsoredPaid: false,
    verifiedPayments: verified.length,
    refundedPayments: refunded.length,
    verifiedRevenueMinor: revenue,
    latestPaymentAt: latest,
  };

  const p = profile ?? { plan: null, plus_until: null, plus_source: null, paid_until: null };
  const mapped = p.plus_source ? SOURCE_BY_PLUS_SOURCE[p.plus_source] : undefined;
  const paystackLabel = p.plus_source === "paystack" || p.plus_source === "paid";

  // Time bought with a payment (Paystack) is still running.
  if (future(p.paid_until, now)) {
    return { ...base, accessPlan: "plus", entitlementSource: hasVerified ? "verified_payment" : "legacy_unknown", entitlementStatus: "active", currentExpiry: p.paid_until, indefinite: false };
  }

  if (p.plan === "plus") {
    const source: EntitlementSource = mapped ?? (paystackLabel && hasVerified ? "verified_payment" : "legacy_unknown");
    const indefinite = !p.plus_until;
    if (indefinite || future(p.plus_until, now)) {
      return { ...base, accessPlan: "plus", entitlementSource: source, entitlementStatus: "active", currentExpiry: p.plus_until, indefinite };
    }
    return { ...base, accessPlan: "free", entitlementSource: source, entitlementStatus: "expired", currentExpiry: p.plus_until, indefinite: false };
  }

  if (p.paid_until) {
    // A past paid period: access has lapsed, but verified money may still be on record.
    return { ...base, accessPlan: "free", entitlementSource: hasVerified ? "verified_payment" : "legacy_unknown", entitlementStatus: "expired", currentExpiry: p.paid_until, indefinite: false };
  }
  return { ...base, accessPlan: "free", entitlementSource: "none", entitlementStatus: "none", currentExpiry: null, indefinite: false };
}

export const SOURCE_LABEL: Record<EntitlementSource, string> = {
  verified_payment: "Verified payment",
  institution_sponsored: "Institution sponsored",
  referral_reward: "Referral reward",
  ambassador_reward: "Ambassador reward",
  creator_reward: "Creator reward",
  trial: "Trial",
  promotion: "Promotion",
  admin_grant: "Admin grant",
  legacy_unknown: "Legacy (unknown origin)",
  none: "None",
};

/** Real active payer: access currently running AND sourced from a verified payment. The only definition used for the paid target. */
export const isRealActivePayer = (s: CommercialState) => s.accessPlan === "plus" && s.entitlementStatus === "active" && s.entitlementSource === "verified_payment" && s.personallyPaid;
