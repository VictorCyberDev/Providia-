import test from "node:test";
import assert from "node:assert/strict";
import { checkoutOpen, isProductionEnv, paymentsLive } from "../../src/lib/payments.ts";

const baseline = {
  NODE_ENV: "production", VERCEL_ENV: undefined, RENDER: "true",
  RENDER_EXTERNAL_URL: "https://providia-staging-a12.onrender.com",
  NEXT_PUBLIC_SITE_URL: "https://providia-staging-a12.onrender.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://disposable-stage.supabase.co",
  PROVIDIA_STAGING_SUPABASE_ORIGIN: "https://disposable-stage.supabase.co",
  PROVIDIA_PRODUCTION_SUPABASE_ORIGIN: "https://not-live-placeholder.supabase.co",
  PROVIDIA_PAYMENTS_MODE: "render-test", PAYSTACK_SECRET_KEY: "sk_test_fake_not_a_real_key"
};

function withEnvironment(overrides, check) {
  const keys = Object.keys(baseline);
  const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const set = (values) => {
    for (const k of keys) if (values[k] === undefined) delete process.env[k]; else process.env[k] = values[k];
  };
  set({ ...baseline, ...overrides });
  try { check(); } finally { set(previous); }
}

test("Render stage can use a fake test key in production Node without advertising live payments", () => {
  withEnvironment({}, () => {
    assert.equal(isProductionEnv(), true);
    assert.equal(checkoutOpen(), true);
    assert.equal(paymentsLive(), false);
  });
  withEnvironment({ NEXT_PUBLIC_SITE_URL: "https://staging.providia.app" }, () => {
    assert.equal(checkoutOpen(), true);
  });
});

test("stage refuses a live, missing or malformed key and invalid opt-in", () => {
  for (const overrides of [
    { PAYSTACK_SECRET_KEY: "sk_live_fake_not_a_real_key" },
    { PAYSTACK_SECRET_KEY: undefined },
    { PAYSTACK_SECRET_KEY: "pk_test_fake_not_a_real_key" },
    { PROVIDIA_PAYMENTS_MODE: "render-tset", PAYSTACK_SECRET_KEY: "sk_live_fake_not_a_real_key" },
  ]) withEnvironment(overrides, () => {
    assert.equal(checkoutOpen(), false);
    assert.equal(paymentsLive(), false);
  });
});

test("public production, managed production alias, unrelated service and unsuitable staging URL stay closed", () => {
  for (const overrides of [
    { NEXT_PUBLIC_SITE_URL: "https://providia.app" },
    { RENDER_EXTERNAL_URL: "https://providia-rsqp.onrender.com" },
    { RENDER_EXTERNAL_URL: "https://another.onrender.com" },
    { RENDER_EXTERNAL_URL: "https://providia-staging-a12.onrender.com.example.org" },
    { NEXT_PUBLIC_SITE_URL: "https://wrong.example.org" },
    { RENDER_EXTERNAL_URL: "http://providia-staging-a12.onrender.com" },
    { NEXT_PUBLIC_SITE_URL: "https://providia-staging-a12.onrender.com/path" },
    { VERCEL_ENV: "production" },
    { RENDER: undefined },
  ]) withEnvironment(overrides, () => assert.equal(checkoutOpen(), false));
});

test("missing, reused or mismatched database origins prevent test checkout", () => {
  for (const overrides of [
    { PROVIDIA_PRODUCTION_SUPABASE_ORIGIN: undefined },
    { PROVIDIA_PRODUCTION_SUPABASE_ORIGIN: "https://disposable-stage.supabase.co" },
    { PROVIDIA_STAGING_SUPABASE_ORIGIN: "https://other-stage.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://not-live-placeholder.supabase.co" },
    { NEXT_PUBLIC_SUPABASE_URL: "http://disposable-stage.supabase.co" },
  ]) withEnvironment(overrides, () => assert.equal(checkoutOpen(), false));
});

test("without opt-in existing production and legacy preview behavior is preserved", () => {
  withEnvironment({ PROVIDIA_PAYMENTS_MODE: undefined }, () => {
    assert.equal(checkoutOpen(), false);
    assert.equal(paymentsLive(), false);
  });
  withEnvironment({ PROVIDIA_PAYMENTS_MODE: undefined, VERCEL_ENV: "preview" }, () => {
    assert.equal(checkoutOpen(), true);
    assert.equal(paymentsLive(), false);
  });
  withEnvironment({ PROVIDIA_PAYMENTS_MODE: undefined, PAYSTACK_SECRET_KEY: "sk_live_fake_not_a_real_key" }, () => {
    assert.equal(checkoutOpen(), true);
    assert.equal(paymentsLive(), true);
  });
});
