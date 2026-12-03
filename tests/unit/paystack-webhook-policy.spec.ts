import { test, expect } from "@playwright/test";
import { settleSignedEvent } from "../../src/lib/payments/paystack-webhook-policy";

const charge = { event: "charge.success", data: { reference: "pv_fixture_101" } };
const refund = { event: "refund.processed", data: { transaction: { reference: "pv_fixture_101" } } };
const unexpected = async () => { throw new Error("unexpected handler call"); };
const fixture = (reason: string) => async () => ({ ok: false, reason });

test("transient transaction verification or durable write failures are retried", async () => {
  for (const reason of ["read-failed", "record-failed", "unverified", "apply-failed", "pending", "ongoing", "processing", "queued"]) {
    expect(await settleSignedEvent(charge, { confirm: fixture(reason), refund: unexpected })).toBe("retry");
  }
  expect(await settleSignedEvent(charge, { confirm: unexpected, refund: unexpected })).toBe("retry");
});

test("already applied or terminal results never create retries", async () => {
  const success = async () => ({ ok: true });
  expect(await settleSignedEvent(charge, { confirm: success, refund: unexpected })).toBe("acknowledge");
  for (const reason of ["bad-reference", "unknown", "currency-mismatch", "amount-mismatch", "refunded", "reversed", "failed", "abandoned"]) {
    expect(await settleSignedEvent(charge, { confirm: fixture(reason), refund: unexpected })).toBe("acknowledge");
  }
});

test("a refund is retried only on temporary failure; next accepted retry can settle", async () => {
  const attempts: string[] = [];
  const providerRefund = async (ref: string) => {
    attempts.push(ref);
    return attempts.length === 1 ? { ok: false, reason: "refund-failed" } : { ok: true };
  };
  expect(await settleSignedEvent(refund, { confirm: unexpected, refund: providerRefund })).toBe("retry");
  expect(await settleSignedEvent(refund, { confirm: unexpected, refund: providerRefund })).toBe("acknowledge");
  expect(attempts).toEqual(["pv_fixture_101", "pv_fixture_101"]);
});

test("malformed and other product events never call settlement", async () => {
  const calls: string[] = [];
  const watch = async (ref: string) => { calls.push(ref); return { ok: true }; };
  const handlers = { confirm: watch, refund: watch };
  for (const x of [null, [], {}, { event: 1 }]) expect(await settleSignedEvent(x, handlers)).toBe("bad-event");
  expect(await settleSignedEvent({event: "unrelated", data: {reference: "pv_fixture_101"}}, handlers)).toBe("acknowledge");
  expect(await settleSignedEvent({event: "charge.success", data: {reference: {}}}, handlers)).toBe("acknowledge");
  expect(calls).toEqual([]);
});
