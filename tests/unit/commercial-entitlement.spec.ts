import { expect, test } from "@playwright/test";
import { commercialState, isRealActivePayer, type PaymentFact, type ProfileFacts } from "../../src/domain/commercial/entitlement";

const NOW = new Date("2026-10-30T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();
const prof = (o: Partial<ProfileFacts> = {}): ProfileFacts => ({ plan: "free", plus_until: null, plus_source: null, paid_until: null, ...o });
const pay = (o: Partial<PaymentFact> = {}): PaymentFact => ({ status: "success", amount_kobo: 550000, currency: "NGN", paid_at: day(-3), refunded_at: null, ...o });

test.describe("commercial truth: access is not payment", () => {
  test("paid time still running with a verified payment is a real active payer", () => {
    const s = commercialState(prof({ paid_until: day(20) }), [pay()], NOW);
    expect(s).toMatchObject({ accessPlan: "plus", entitlementSource: "verified_payment", entitlementStatus: "active", personallyPaid: true });
    expect(s.verifiedRevenueMinor).toEqual({ NGN: 550000 });
    expect(isRealActivePayer(s)).toBe(true);
  });

  test("admin grant, trial, referral, ambassador, creator and promotion access are never paid", () => {
    for (const [src, want] of [["admin", "admin_grant"], ["trial", "trial"], ["referral", "referral_reward"], ["ambassador", "ambassador_reward"], ["creator", "creator_reward"], ["promo", "promotion"]] as const) {
      const s = commercialState(prof({ plan: "plus", plus_source: src, plus_until: day(10) }), [], NOW);
      expect(s.entitlementSource).toBe(want);
      expect(s.accessPlan).toBe("plus");
      expect(s.personallyPaid).toBe(false);
      expect(isRealActivePayer(s)).toBe(false);
    }
  });

  test("an indefinite admin grant has no end date and still is not paid", () => {
    const s = commercialState(prof({ plan: "plus", plus_source: "admin" }), [], NOW);
    expect(s).toMatchObject({ entitlementStatus: "active", indefinite: true, personallyPaid: false });
  });

  test("an expired trial is free access with source trial and status expired", () => {
    const s = commercialState(prof({ plan: "plus", plus_source: "trial", plus_until: day(-2) }), [], NOW);
    expect(s).toMatchObject({ accessPlan: "free", entitlementSource: "trial", entitlementStatus: "expired" });
  });

  test("plus with no recorded source, or paid_until without any payment, is legacy_unknown, never a payment", () => {
    expect(commercialState(prof({ plan: "plus", plus_until: day(5) }), [], NOW)).toMatchObject({ entitlementSource: "legacy_unknown", personallyPaid: false });
    expect(commercialState(prof({ paid_until: day(5) }), [], NOW)).toMatchObject({ entitlementSource: "legacy_unknown", personallyPaid: false });
    expect(commercialState(prof({ plan: "plus", plus_source: "paystack", plus_until: day(5) }), [], NOW).entitlementSource).toBe("legacy_unknown");
  });

  test("a refunded payment is not verified revenue and does not make someone a payer", () => {
    const s = commercialState(prof({ paid_until: day(5) }), [pay({ refunded_at: day(-1) })], NOW);
    expect(s.personallyPaid).toBe(false);
    expect(s.refundedPayments).toBe(1);
    expect(s.verifiedRevenueMinor).toEqual({});
    expect(s.entitlementSource).toBe("legacy_unknown");
    expect(isRealActivePayer(s)).toBe(false);
  });

  test("a lapsed payer keeps verified history but is not an active payer", () => {
    const s = commercialState(prof({ paid_until: day(-1) }), [pay()], NOW);
    expect(s).toMatchObject({ accessPlan: "free", entitlementStatus: "expired", personallyPaid: true });
    expect(isRealActivePayer(s)).toBe(false);
  });

  test("pending and failed payments never count; revenue is kept per currency", () => {
    const s = commercialState(prof(), [pay({ status: "pending" }), pay({ status: "failed" }), pay({ amount_kobo: 100, currency: "usd" }), pay({ amount_kobo: 250 })], NOW);
    expect(s.verifiedPayments).toBe(2);
    expect(s.verifiedRevenueMinor).toEqual({ USD: 100, NGN: 250 });
  });

  test("no profile and no payments is simply free", () => {
    expect(commercialState(null, [], NOW)).toMatchObject({ accessPlan: "free", entitlementSource: "none", entitlementStatus: "none", personallyPaid: false });
  });

  test("sponsored is a source, but sponsoredPaid stays false until a deal ledger exists", () => {
    const s = commercialState(prof({ plan: "plus", plus_source: "institution", plus_until: day(30) }), [], NOW);
    expect(s).toMatchObject({ entitlementSource: "institution_sponsored", personallyPaid: false, sponsoredPaid: false });
  });
});
