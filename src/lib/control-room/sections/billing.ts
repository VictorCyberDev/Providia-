import { breakdownTable, countsText, counts, fmtAgo, fmtN, K_FLOOR, kBreakdown, makeTile, num, obj, readMetric, sectionOf, str, type MetricResult, type SectionView, type SqlSection } from "../model";

export const BILLING_DEF = {
  id: "billing",
  title: "Billing (aggregate only)",
  summary: "Counts by plan state and payment status. No references, user ids, card data, secrets or per-person amounts are read.",
};
const FN = "control_room_billing()";

const planLabel = (l: string) => ({ plus_paid: "Plus (paid)", plus_trial: "Plus (trial)", plus_referral: "Plus (referral)", plus_admin: "Plus (granted)", plus_unspecified: "Plus (source not recorded)", lapsed: "Lapsed Plus", free: "Free" })[l] ?? l.replaceAll("_", " ");

export function buildBilling(raw: SqlSection): SectionView {
  const asOf = raw.as_of;
  const m = (k: string) => readMetric(raw, k);

  const plan = m("plan_states");
  const planTile = makeTile(
    { id: "plans", label: "Accounts by plan state", definition: "Profiles grouped by the same rule as my_plan(): paid_until in the future = paid; else plan plus and not past plus_until = by source; else lapsed or free. Plus never affects ranking, eligibility or verification.", window: "Current state", source: `profiles · ${FN}.plan_states`, confidence: `User-derived: groups with fewer than ${K_FLOOR} accounts are hidden, and the total is withheld when any group is hidden.` },
    plan,
    asOf,
    (v) => { const b = kBreakdown(v); return { value: b.total === null ? "withheld" : fmtN(b.total), detail: b.total === null ? `${b.hiddenBuckets} small group${b.hiddenBuckets === 1 ? "" : "s"} hidden (fewer than ${K_FLOOR}); see the table` : `${b.rows.length} plan states`, reason: b.total === null ? `a group below ${K_FLOOR} exists` : undefined }; },
  );
  const planTable = breakdownTable({ id: "plan-table", caption: "Accounts by plan state", labelHeader: "Plan state", countHeader: "Accounts", empty: "No accounts recorded.", labelOf: planLabel, note: "Source: control_room_billing().plan_states." }, plan);

  const pay = m("payments_by_status") as MetricResult<Record<string, unknown>>;
  const payTile = makeTile(
    { id: "payments", label: "Payments, 30 days", definition: "One-time payments created in the window, by status.", window: "30 days before the as-of time (7-day table below)", source: `payments · ${FN}.payments_by_status`, confidence: `User-derived counts under the ${K_FLOOR}-person floor. Paystack webhook delivery for one-time payments is not recorded, so webhook health cannot be stated for them.` },
    pay,
    asOf,
    (v) => { const b = kBreakdown(obj(v).days_30); return { value: b.total === null ? "withheld" : fmtN(b.total), detail: b.total === null ? `${b.hiddenBuckets} small status group${b.hiddenBuckets === 1 ? "" : "s"} hidden` : `latest payment ${fmtAgo(str(obj(v).latest_paid_at), asOf)}` }; },
  );
  const payTable30 = breakdownTable({ id: "payments-30d", caption: "Payments by status: last 30 days", labelHeader: "Status", countHeader: "Payments", empty: "No payments in this window.", note: "Source: control_room_billing().payments_by_status.days_30." }, pay, (v) => obj(v).days_30);
  const payTable7 = breakdownTable({ id: "payments-7d", caption: "Payments by status: last 7 days", labelHeader: "Status", countHeader: "Payments", empty: "No payments in this window.", note: "Source: control_room_billing().payments_by_status.days_7." }, pay, (v) => obj(v).days_7);

  const rec = m("recurring") as MetricResult<Record<string, unknown>>;
  const recTile =
    rec.state === "not_connected"
      ? makeTile(
          { id: "recurring", label: "Recurring subscriptions", definition: "Recurring-billing subscriptions by status (migration 0036).", window: "Current state", source: `billing_subscriptions, billing_plans · ${FN}.recurring`, confidence: "Feature-detected: the tables are not present in this database." },
          rec,
          asOf,
          () => ({ value: null }),
        )
      : makeTile(
          { id: "recurring", label: "Recurring subscriptions", definition: "Recurring-billing subscriptions by status (migration 0036).", window: "Current state", source: `billing_subscriptions, billing_plans · ${FN}.recurring`, confidence: `User-derived: statuses under ${K_FLOOR} subscriptions are hidden.` },
          rec,
          asOf,
          (v) => { const b = kBreakdown(obj(v).subscriptions); const plans = num(obj(v).plans_active) ?? 0; return { value: b.total === null ? "withheld" : fmtN(b.total), detail: `${fmtN(plans)} active plan${plans === 1 ? "" : "s"}${b.rows.length ? ` · ${b.rows.map((r) => `${r.label.replaceAll("_", " ")} ${fmtN(r.n)}`).join(" · ")}` : ""}${b.hiddenBuckets ? ` · ${b.hiddenBuckets} small group${b.hiddenBuckets === 1 ? "" : "s"} hidden` : ""}` }; },
        );
  // Honest wording for the unapplied case: "recurring billing not enabled" (the tables, not a measurement of zero).
  if (recTile.state === "not_connected") recTile.reason = "recurring billing not enabled (migration 0036 is not applied to this database)";

  const hooks = m("webhooks");
  const hookTile = makeTile(
    { id: "webhooks", label: "Billing webhook health", definition: "Recorded recurring-billing webhook events and their outcomes. Shown only because the ledger exists; empty means nothing has been received yet.", window: "7 days before the as-of time", source: `billing_webhook_events · ${FN}.webhooks`, confidence: "Recurring-billing webhooks only. One-time Paystack payments do not write to this ledger." },
    hooks,
    asOf,
    (v) => {
      const h = obj(v);
      const total = num(h.recorded_total) ?? 0;
      if (total === 0) return { value: "no events recorded", detail: "the ledger exists but has received nothing, so health cannot be stated" };
      const o = counts(h.outcomes_7d);
      const bad = (o.error ?? 0) + (o.mismatch ?? 0) + (o.unknown_subscription ?? 0);
      return { value: `${fmtN(total)} recorded`, detail: `last ${fmtAgo(str(h.last_received_at), asOf)} · 7 d: ${countsText(o) || "none"}`, tone: bad > 0 ? "attention" : "neutral" };
    },
  );

  return sectionOf(BILLING_DEF, asOf, [planTile, payTile, recTile, hookTile], [planTable, payTable30, payTable7]);
}
