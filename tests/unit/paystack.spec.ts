import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { checkoutAmountKobo, validReference, validSignature } from "../../src/lib/paystack";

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
