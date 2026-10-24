import { expect, test } from "@playwright/test";
import { EMPTY_STATE, applyEvent, chargeMatchesPlan, checkoutDisclosure, classify, plusUntil, recurringEnabled, settle, subscriptionGrantsPlus, type SubscriptionEvent, type SubscriptionState } from "../../src/lib/billing/subscription";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const NOW = d("2026-11-10");
const ev = (kind: SubscriptionEvent["kind"], at: string, extra: Partial<SubscriptionEvent> = {}): SubscriptionEvent => ({ kind, occurredAt: d(at), ...extra });
const run = (events: SubscriptionEvent[], now = NOW) => events.reduce<SubscriptionState>((s, e) => applyEvent(s, e, now).state, EMPTY_STATE);

test.describe("recurring Plus core", () => {
  test("creation then renewals move paid-through forward and stay active", () => {
    const s = run([ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14"), nextRenewalAt: d("2026-11-14") }), ev("renewal_paid", "2026-11-14", { periodEnd: d("2026-12-14"), nextRenewalAt: d("2026-12-14") })], d("2026-11-15"));
    expect(s.status).toBe("active");
    expect(s.paidThrough).toEqual(d("2026-12-14"));
    expect(subscriptionGrantsPlus(s, d("2026-11-15"))).toBe(true);
  });

  test("idempotent: replaying an event changes nothing", () => {
    const e = ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14") });
    const once = applyEvent(EMPTY_STATE, e, NOW).state;
    const twice = applyEvent(once, e, NOW);
    expect(twice.changed).toBe(false);
  });

  test("a failed renewal does not extend access and there is no grace", () => {
    const s = run([ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14") }), ev("renewal_failed", "2026-11-14")], d("2026-11-14"));
    expect(s.status).toBe("expired"); // paid-through reached; failure never bought time
    const before = run([ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14") }), ev("renewal_failed", "2026-11-01")], d("2026-11-02"));
    expect(before.status).toBe("past_due");
    expect(subscriptionGrantsPlus(before, d("2026-11-02"))).toBe(true); // still paid through 14 Nov
    expect(subscriptionGrantsPlus(before, d("2026-11-14"))).toBe(false);
  });

  test("cancellation keeps access until the paid date, then expires; a late payment cannot re-enable renewal", () => {
    const base = [ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14"), nextRenewalAt: d("2026-11-14") }), ev("renewal_cancelled", "2026-10-20")];
    const mid = run(base, d("2026-11-01"));
    expect(mid.status).toBe("non_renewing");
    expect(mid.nextRenewalAt).toBeNull();
    expect(subscriptionGrantsPlus(mid, d("2026-11-01"))).toBe(true);
    const after = run([...base, ev("subscription_ended", "2026-11-14")], d("2026-11-20"));
    expect(after.status).toBe("expired");
    expect(subscriptionGrantsPlus(after, d("2026-11-20"))).toBe(false);
    const late = run([...base, ev("renewal_paid", "2026-10-25", { periodEnd: d("2026-12-14"), nextRenewalAt: d("2026-12-14") })], d("2026-11-01"));
    expect(late.status).toBe("non_renewing");
    expect(late.paidThrough).toEqual(d("2026-12-14")); // money received is honoured
    expect(late.nextRenewalAt).toBeNull();
  });

  test("out-of-order events cannot regress status, but a late payment still extends time", () => {
    const s = run([
      ev("subscription_created", "2026-10-15", { periodEnd: d("2026-11-14") }),
      ev("renewal_cancelled", "2026-10-20"),
      ev("renewal_failed", "2026-10-18"), // arrives late; older than the cancellation
    ], d("2026-11-01"));
    expect(s.status).toBe("non_renewing");
    const late = applyEvent(s, ev("renewal_paid", "2026-10-19", { periodEnd: d("2026-12-14") }), d("2026-11-01")).state;
    expect(late.paidThrough).toEqual(d("2026-12-14"));
    expect(late.status).toBe("non_renewing");
  });

  test("paid-through never moves backwards", () => {
    const s = run([ev("renewal_paid", "2026-11-14", { periodEnd: d("2026-12-14") }), ev("renewal_paid", "2026-11-15", { periodEnd: d("2026-11-20") })], d("2026-11-16"));
    expect(s.paidThrough).toEqual(d("2026-12-14"));
  });

  test("settle: a pending subscription is not expired by the clock", () => {
    expect(settle(EMPTY_STATE, NOW).status).toBe("pending");
    expect(subscriptionGrantsPlus(EMPTY_STATE, NOW)).toBe(false);
  });
});

test.describe("classification and legacy prepaid protection", () => {
  const active: SubscriptionState = { status: "active", paidThrough: d("2026-12-01"), nextRenewalAt: d("2026-12-01"), lastEventAt: d("2026-11-01") };
  test("never-paid is free; old one-time payer is legacy prepaid, not recurring", () => {
    expect(classify({ prepaidUntil: null, hasPaidBefore: false, subscription: null }, NOW)).toBe("free");
    expect(classify({ prepaidUntil: d("2026-12-20"), hasPaidBefore: true, subscription: null }, NOW)).toBe("legacy_prepaid_active");
    expect(classify({ prepaidUntil: d("2026-10-20"), hasPaidBefore: true, subscription: null }, NOW)).toBe("legacy_prepaid_expired");
    expect(classify({ prepaidUntil: null, hasPaidBefore: true, subscription: null, refunded: true }, NOW)).toBe("refunded");
  });
  test("recurring classes", () => {
    expect(classify({ prepaidUntil: null, hasPaidBefore: true, subscription: active }, NOW)).toBe("recurring_active");
    expect(classify({ prepaidUntil: null, hasPaidBefore: true, subscription: { ...active, status: "non_renewing" } }, NOW)).toBe("cancel_at_period_end");
    expect(classify({ prepaidUntil: null, hasPaidBefore: true, subscription: { ...active, status: "past_due" } }, NOW)).toBe("past_due");
    expect(classify({ prepaidUntil: null, hasPaidBefore: true, subscription: { ...active, paidThrough: d("2026-11-01") } }, NOW)).toBe("expired");
  });
  test("prepaid days are never shortened: plusUntil is the later of both windows", () => {
    expect(plusUntil({ prepaidUntil: d("2027-03-01"), hasPaidBefore: true, subscription: active }, NOW)).toEqual(d("2027-03-01"));
    expect(plusUntil({ prepaidUntil: d("2026-11-20"), hasPaidBefore: true, subscription: active }, NOW)).toEqual(d("2026-12-01"));
    expect(plusUntil({ prepaidUntil: null, hasPaidBefore: false, subscription: null }, NOW)).toBeNull();
  });
});

test.describe("charge verification and gating", () => {
  const plan = { amountMinor: 550_000, currency: "NGN", interval: "monthly" as const, providerPlanCode: "PLN_x" };
  test("a charge renews only when amount, currency and plan all match", () => {
    expect(chargeMatchesPlan(plan, { amountMinor: 550_000, currency: "NGN", planCode: "PLN_x" })).toBe("ok");
    expect(chargeMatchesPlan(plan, { amountMinor: 1, currency: "NGN" })).toBe("amount-mismatch");
    expect(chargeMatchesPlan(plan, { amountMinor: 550_000, currency: "USD" })).toBe("currency-mismatch");
    expect(chargeMatchesPlan(plan, { amountMinor: 550_000, currency: "NGN", planCode: "PLN_other" })).toBe("plan-mismatch");
  });
  test("recurring checkout is off unless flag, plan code and a live key are all present", () => {
    expect(recurringEnabled({}, true)).toBe(false);
    expect(recurringEnabled({ RECURRING_PLUS: "1" }, true)).toBe(false);
    expect(recurringEnabled({ RECURRING_PLUS: "1", PAYSTACK_PLAN_CODE: "PLN_x" }, false)).toBe(false);
    expect(recurringEnabled({ RECURRING_PLUS: "1", PAYSTACK_PLAN_CODE: "PLN_x" }, true)).toBe(true);
  });
  test("disclosure states charge, currency, interval, auto-renewal and how to cancel", () => {
    const x = checkoutDisclosure(plan, d("2026-11-10"));
    expect(x).toMatchObject({ chargeTodayMinor: 550_000, currency: "NGN", interval: "monthly", renewsAutomatically: true });
    expect(x.nextRenewalApprox).toEqual(d("2026-12-10"));
    expect(x.cancel).toMatch(/Cancel/);
  });
});
