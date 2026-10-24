/**
 * Recurring Plus: the provider-independent core. Pure functions only, so every outcome is unit-tested.
 *
 * Three separate things (never conflate them):
 *   PAYMENT      a financial event (a row in `payments`).
 *   SUBSCRIPTION a recurring relationship with the payment provider (`billing_subscriptions`).
 *   ENTITLEMENT  whether the person has Plus now (derived here from paid-through dates, never stored as a boolean).
 *
 * There is no grace period: access ends at the paid-through date, and a failed renewal does not extend it.
 * Nothing here talks to Paystack. Normalising a provider webhook into a `SubscriptionEvent` is the adapter's job,
 * and the adapter is the only code that needs to match the provider's documented payloads.
 */

export type SubscriptionStatus = "pending" | "active" | "non_renewing" | "past_due" | "canceled" | "expired";

export type SubscriptionState = {
  status: SubscriptionStatus;
  /** Access is paid up to this instant (exclusive). Only ever moves forward. */
  paidThrough: Date | null;
  /** When the provider says the next charge will happen; null once renewal is off. */
  nextRenewalAt: Date | null;
  /** The newest provider event time applied; used to refuse out-of-order events. */
  lastEventAt: Date | null;
};

export type SubscriptionEventKind =
  | "subscription_created"
  | "renewal_paid"
  | "renewal_failed"
  | "renewal_cancelled" // provider will not renew at the next date
  | "subscription_ended"; // provider has disabled it

export type SubscriptionEvent = {
  kind: SubscriptionEventKind;
  occurredAt: Date;
  /** For created / renewal_paid: the end of the period just paid for. */
  periodEnd?: Date | null;
  /** For created / renewal_paid: the next charge date, if the provider gives one. */
  nextRenewalAt?: Date | null;
};

export const EMPTY_STATE: SubscriptionState = { status: "pending", paidThrough: null, nextRenewalAt: null, lastEventAt: null };

const later = (a: Date | null, b: Date | null | undefined): Date | null => (b && (!a || b > a) ? b : a);

/**
 * Applies one verified event. Returns the new state and whether anything changed.
 *  - Ordering: an event older than the newest applied one never moves the status. A late `renewal_paid` still extends
 *    paidThrough, because money received is never ignored, and paidThrough only moves forward.
 *  - Idempotence: applying the same event twice gives the same state (dates only move forward, statuses are absolute).
 */
export function applyEvent(state: SubscriptionState, ev: SubscriptionEvent, now: Date): { state: SubscriptionState; changed: boolean } {
  const stale = state.lastEventAt !== null && ev.occurredAt < state.lastEventAt;
  let next: SubscriptionState = { ...state };

  if (ev.kind === "subscription_created" || ev.kind === "renewal_paid") {
    next.paidThrough = later(state.paidThrough, ev.periodEnd);
    if (!stale) {
      // A payment received after cancellation was requested does not re-enable renewal by itself.
      const keepNonRenewing = state.status === "non_renewing" || state.status === "canceled";
      next.status = keepNonRenewing ? state.status : "active";
      next.nextRenewalAt = keepNonRenewing ? null : (ev.nextRenewalAt ?? state.nextRenewalAt);
    }
  } else if (!stale) {
    if (ev.kind === "renewal_failed") {
      if (state.status === "active" || state.status === "past_due") next.status = "past_due";
    } else if (ev.kind === "renewal_cancelled") {
      if (state.status !== "canceled" && state.status !== "expired") next.status = "non_renewing";
      next.nextRenewalAt = null;
    } else if (ev.kind === "subscription_ended") {
      next.status = "canceled";
      next.nextRenewalAt = null;
    }
  }

  if (!stale) next.lastEventAt = later(state.lastEventAt, ev.occurredAt);
  next = settle(next, now);
  const changed =
    next.status !== state.status ||
    next.paidThrough?.getTime() !== state.paidThrough?.getTime() ||
    next.nextRenewalAt?.getTime() !== state.nextRenewalAt?.getTime() ||
    next.lastEventAt?.getTime() !== state.lastEventAt?.getTime();
  return { state: next, changed };
}

/** Time passing: once the paid-through date is behind us the subscription is expired, whatever else it was. */
export function settle(state: SubscriptionState, now: Date): SubscriptionState {
  if (state.status === "pending") return state;
  if (state.paidThrough && state.paidThrough <= now && state.status !== "expired") return { ...state, status: "expired", nextRenewalAt: null };
  return state;
}

/** Entitlement is paid-through arithmetic only. Status never grants access on its own. */
export function subscriptionGrantsPlus(state: SubscriptionState, now: Date): boolean {
  return !!state.paidThrough && state.paidThrough > now && state.status !== "pending" && state.status !== "expired";
}

export type PlusClass =
  | "free"
  | "legacy_prepaid_active"
  | "legacy_prepaid_expired"
  | "recurring_active"
  | "cancel_at_period_end"
  | "past_due"
  | "expired"
  | "refunded";

export type PersonBilling = {
  /** profiles.paid_until: the prepaid (one-time payment) window. Never shortened by the subscription system. */
  prepaidUntil: Date | null;
  hasPaidBefore: boolean;
  subscription: SubscriptionState | null;
  /** Latest payment was refunded and nothing else is paid. */
  refunded?: boolean;
};

export function classify(p: PersonBilling, now: Date): PlusClass {
  const sub = p.subscription ? settle(p.subscription, now) : null;
  if (sub && sub.status !== "pending") {
    if (sub.status === "active" && subscriptionGrantsPlus(sub, now)) return "recurring_active";
    if (sub.status === "non_renewing" && subscriptionGrantsPlus(sub, now)) return "cancel_at_period_end";
    if (sub.status === "canceled" && subscriptionGrantsPlus(sub, now)) return "cancel_at_period_end";
    if (sub.status === "past_due" && subscriptionGrantsPlus(sub, now)) return "past_due";
  }
  if (p.prepaidUntil && p.prepaidUntil > now) return "legacy_prepaid_active";
  if (p.refunded) return "refunded";
  if (sub && sub.status !== "pending") return "expired";
  if (p.prepaidUntil) return "legacy_prepaid_expired";
  return p.hasPaidBefore ? "expired" : "free";
}

/** Plus ends at the latest of the prepaid window and the subscription's paid-through. The prepaid window is never reduced. */
export function plusUntil(p: PersonBilling, now: Date): Date | null {
  const prepaid = p.prepaidUntil && p.prepaidUntil > now ? p.prepaidUntil : null;
  const sub = p.subscription && subscriptionGrantsPlus(settle(p.subscription, now), now) ? p.subscription.paidThrough : null;
  return later(prepaid, sub);
}

export type PlanTerms = { amountMinor: number; currency: string; interval: "monthly" | "annually"; providerPlanCode: string };
export type Charge = { amountMinor: number; currency: string; planCode?: string | null };

/**
 * A provider charge may renew a subscription only if it matches the plan we sold: same amount, currency and plan.
 * Anything else is recorded and flagged, never applied.
 */
export function chargeMatchesPlan(plan: PlanTerms, c: Charge): "ok" | "amount-mismatch" | "currency-mismatch" | "plan-mismatch" {
  if (c.currency !== plan.currency) return "currency-mismatch";
  if (c.amountMinor !== plan.amountMinor) return "amount-mismatch";
  if (c.planCode && c.planCode !== plan.providerPlanCode) return "plan-mismatch";
  return "ok";
}

/** Whether recurring checkout may be shown or started. Off unless explicitly enabled, and never on a test-only setup in production. */
export function recurringEnabled(env: { RECURRING_PLUS?: string; PAYSTACK_PLAN_CODE?: string }, paymentsLive: boolean): boolean {
  return env.RECURRING_PLUS === "1" && !!env.PAYSTACK_PLAN_CODE && paymentsLive;
}

/** What the checkout must tell the person before they pay (nothing here is optional copy). */
export function checkoutDisclosure(plan: PlanTerms, firstChargeAt: Date) {
  const periodMs = plan.interval === "monthly" ? 30 : 365;
  return {
    chargeTodayMinor: plan.amountMinor,
    currency: plan.currency,
    interval: plan.interval,
    renewsAutomatically: true,
    nextRenewalApprox: new Date(firstChargeAt.getTime() + periodMs * 86_400_000),
    cancel: "Cancel any time from Plan settings; you keep Plus until the date you have paid for.",
  };
}
