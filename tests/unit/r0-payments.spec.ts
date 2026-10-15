import { expect, test } from "@playwright/test";
import { paymentsLive } from "../../src/lib/payments";
import { PAYSTACK_ON } from "../../src/lib/paystack";

const original = process.env.PAYSTACK_SECRET_KEY;
test.afterEach(() => {
  if (original === undefined) delete process.env.PAYSTACK_SECRET_KEY;
  else process.env.PAYSTACK_SECRET_KEY = original;
});

const set = (value: string | undefined) => {
  if (value === undefined) delete process.env.PAYSTACK_SECRET_KEY;
  else process.env.PAYSTACK_SECRET_KEY = value;
};

test.describe("R0 paymentsLive", () => {
  test("is true only for a present key that starts with sk_live_", () => {
    const cases: Array<[string | undefined, boolean]> = [
      [undefined, false],
      ["", false],
      ["sk_test_abc123", false],
      ["pk_live_abc123", false],
      ["live_sk_abc123", false],
      [" sk_live_abc123", false],
      ["sk_live_", true],
      ["sk_live_abc123", true],
    ];
    for (const [value, want] of cases) {
      set(value);
      expect(paymentsLive(), JSON.stringify(value)).toBe(want);
    }
  });

  test("the checkout gate and the page helper always agree", () => {
    for (const value of [undefined, "", "sk_test_abc123", "sk_live_abc123"]) {
      set(value);
      expect(PAYSTACK_ON(), JSON.stringify(value)).toBe(paymentsLive());
    }
  });

  test("returns a plain boolean and never the key", () => {
    set("sk_live_secret_value_do_not_leak");
    const result = paymentsLive();
    expect(typeof result).toBe("boolean");
    expect(JSON.stringify(result)).not.toContain("secret_value");
  });
});
