import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkoutAmountKobo, validReference, validSignature, verdict, type Txn } from "../../src/lib/paystack";

const FAKE_SECRET = "sk_test_unit_only_not_a_real_key";

test.describe("paystack rules", () => {
  test("price comes from the server: ₦5,500 × allowed months, in kobo", () => {
    expect(checkoutAmountKobo(1)).toEqual({ months: 1, kobo: 550_000 });
    expect(checkoutAmountKobo(3)).toEqual({ months: 3, kobo: 1_650_000 });
    expect(checkoutAmountKobo(12)).toEqual({ months: 12, kobo: 6_600_000 });
  });

  test("anything else the browser sends falls back to 1 month at the fixed price", () => {
    for (const bad of [0, 2, 5, -1, 1.5, "12", null, undefined, { months: 12 }, 9999]) expect(checkoutAmountKobo(bad)).toEqual({ months: 1, kobo: 550_000 });
  });

  test("webhook signature: valid HMAC-SHA512 accepted; tampered, missing or wrong-key rejected", () => {
    const body = JSON.stringify({ event: "charge.success", data: { reference: "pv_abc_123456" } });
    const sig = createHmac("sha512", FAKE_SECRET).update(body).digest("hex");
    expect(validSignature(body, sig, FAKE_SECRET)).toBe(true);
    expect(validSignature(body.replace("success", "failed"), sig, FAKE_SECRET)).toBe(false);
    expect(validSignature(body, null, FAKE_SECRET)).toBe(false);
    expect(validSignature(body, sig, "sk_test_some_other_key")).toBe(false);
    expect(validSignature(body, sig, "")).toBe(false); // no secret configured → nothing is trusted
    expect(validSignature(body, "short", FAKE_SECRET)).toBe(false);
  });

  test("only Providia-generated references are processed", () => {
    expect(validReference("pv_mfx1a2_0a1b2c3d4e")).toBe(true);
    for (const bad of ["", "pv_", "abc_123456", "pv_UPPER_123456", "pv_abc;drop_table", `pv_${"a".repeat(60)}`]) expect(validReference(bad)).toBe(false);
  });
});

test.describe("paystack verdicts (what Paystack's answer leads to)", () => {
  const exp = { reference: "pv_abc_1234567", amountKobo: 550_000, currency: "NGN" };
  const txn = (over: Partial<Txn>): Txn => ({ status: "success", reference: exp.reference, amount: 550_000, currency: "NGN", ...over });

  test("only an exact successful NGN payment for this reference is applied", () => {
    expect(verdict(exp, txn({}))).toEqual({ kind: "apply" });
  });
  test("10 failed / 11 abandoned / 12 pending payments are recorded, never applied", () => {
    for (const status of ["failed", "abandoned", "pending", "ongoing", "processing"]) expect(verdict(exp, txn({ status }))).toEqual({ kind: "record", status });
  });
  test("13 amount mismatch (even ₦1 short or over) is never applied", () => {
    expect(verdict(exp, txn({ amount: 549_900 }))).toEqual({ kind: "mismatch", reason: "amount-mismatch" });
    expect(verdict(exp, txn({ amount: 550_100 }))).toEqual({ kind: "mismatch", reason: "amount-mismatch" });
  });
  test("14 currency mismatch is never applied", () => {
    expect(verdict(exp, txn({ currency: "USD" }))).toEqual({ kind: "mismatch", reason: "currency-mismatch" });
    expect(verdict({ ...exp, currency: "USD" }, txn({ currency: "USD" }))).toEqual({ kind: "mismatch", reason: "currency-mismatch" });
  });
  test("17 a reversed transaction is treated as a refund", () => {
    expect(verdict(exp, txn({ status: "reversed" }))).toEqual({ kind: "refund" });
  });
  test("no answer, or an answer about a different reference, is unverified", () => {
    expect(verdict(exp, null)).toEqual({ kind: "unverified" });
    expect(verdict(exp, txn({ reference: "pv_other_1234567" }))).toEqual({ kind: "unverified" });
  });
});
