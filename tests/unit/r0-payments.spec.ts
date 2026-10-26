import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { checkoutOpen, isProductionEnv, paymentsLive } from "../../src/lib/payments";
import { PAYSTACK_ON } from "../../src/lib/paystack";

const env = process.env as Record<string, string | undefined>;
const saved = { PAYSTACK_SECRET_KEY: env.PAYSTACK_SECRET_KEY, VERCEL_ENV: env.VERCEL_ENV, NODE_ENV: env.NODE_ENV };
test.afterEach(() => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
});

function setup(key: string | undefined, where: "production" | "preview" | "development" | "node-production" | "node-development") {
  const set = (k: string, v: string | undefined) => (v === undefined ? delete env[k] : (env[k] = v));
  set("PAYSTACK_SECRET_KEY", key);
  set("VERCEL_ENV", where === "production" || where === "preview" || where === "development" ? where : undefined);
  set("NODE_ENV", where === "node-development" || where === "development" ? "development" : "production");
}

test.describe("R0 paymentsLive (public copy)", () => {
  test("is true only for a present key that starts with sk_live_, in any environment", () => {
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
    for (const where of ["production", "preview", "node-development"] as const) {
      for (const [value, want] of cases) {
        setup(value, where);
        expect(paymentsLive(), `${where} ${JSON.stringify(value)}`).toBe(want);
      }
    }
  });

  test("a test key never changes public copy, even where checkout accepts it", () => {
    setup("sk_test_abc123", "preview");
    expect(checkoutOpen()).toBe(true);
    expect(paymentsLive()).toBe(false);
  });

  test("the /pricing page and its view depend on paymentsLive only", () => {
    const root = join(__dirname, "../..");
    for (const file of ["src/app/(web)/pricing/page.tsx", "src/components/web/PricingView.tsx"]) {
      const text = readFileSync(join(root, file), "utf8");
      expect(text, file).not.toMatch(/checkoutOpen|PAYSTACK_ON|isProductionEnv/);
    }
    expect(readFileSync(join(root, "src/app/(web)/pricing/page.tsx"), "utf8")).toMatch(/paymentsLive\(\)/);
  });

  test("returns plain booleans and never the key", () => {
    setup("sk_live_secret_value_do_not_leak", "production");
    for (const result of [paymentsLive(), checkoutOpen(), isProductionEnv()]) {
      expect(typeof result).toBe("boolean");
      expect(JSON.stringify(result)).not.toContain("secret_value");
    }
  });
});

test.describe("R0 checkout gate", () => {
  test("production with a test key is closed", () => {
    for (const where of ["production", "node-production"] as const) {
      setup("sk_test_abc123", where);
      expect(isProductionEnv(), where).toBe(true);
      expect(checkoutOpen(), where).toBe(false);
      expect(PAYSTACK_ON(), where).toBe(false);
    }
  });

  test("production with a live key is open", () => {
    for (const where of ["production", "node-production"] as const) {
      setup("sk_live_abc123", where);
      expect(checkoutOpen(), where).toBe(true);
      expect(PAYSTACK_ON(), where).toBe(true);
    }
  });

  test("outside production a test key opens checkout, and a live key still does", () => {
    for (const where of ["preview", "development", "node-development"] as const) {
      setup("sk_test_abc123", where);
      expect(isProductionEnv(), where).toBe(false);
      expect(checkoutOpen(), where).toBe(true);
      expect(PAYSTACK_ON(), where).toBe(true);
      setup("sk_live_abc123", where);
      expect(checkoutOpen(), where).toBe(true);
    }
  });

  test("no key, or a key that is neither live nor test, is closed everywhere", () => {
    for (const where of ["production", "preview", "node-development"] as const) {
      for (const value of [undefined, "", "pk_test_abc", "sk_abc", "sk_testing"]) {
        setup(value, where);
        expect(checkoutOpen(), `${where} ${JSON.stringify(value)}`).toBe(false);
        expect(PAYSTACK_ON()).toBe(false);
      }
    }
  });

  test("Vercel preview counts as non-production even though NODE_ENV is production", () => {
    setup("sk_test_abc123", "preview");
    expect(env.NODE_ENV).toBe("production");
    expect(isProductionEnv()).toBe(false);
  });
});
