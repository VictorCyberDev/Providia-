"use strict";

// Loaded only into the disposable Next server, never during build/deploy.
// Keep the real route, HMAC, verdict, network fetch and PostgreSQL path unchanged.
// Rebase exactly the provider verification request onto the in-process loopback fixture.
if (process.env.CI !== "true" || process.env.PROVIDIA_M09_WEBHOOK_PROOF !== "1" ||
    process.env.NEXT_PUBLIC_SITE_URL !== "http://127.0.0.1:3137" ||
    !/^http:\/\/(?:127\.0\.0\.1|localhost):54321$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "") ||
    !/^sk_test_local_m09_[a-f0-9]{40}$/.test(process.env.PAYSTACK_SECRET_KEY ?? "") ||
    !/^pv_m09_[a-f0-9]{24}$/.test(process.env.PROVIDIA_M09_REFERENCE ?? "")) {
  throw new Error("Refusing to load Paystack fixture outside the disposable test");
}

const nativeFetch = globalThis.fetch.bind(globalThis);
const wanted = "/transaction/verify/" + process.env.PROVIDIA_M09_REFERENCE;
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (url.href === "https://api.paystack.co" + wanted) {
    return nativeFetch("http://127.0.0.1:3138" + wanted, { ...init, redirect: "error" });
  }
  if (url.origin === process.env.NEXT_PUBLIC_SUPABASE_URL || url.origin === "http://127.0.0.1:3137") {
    return nativeFetch(input, { ...init, redirect: "error" });
  }
  return Promise.reject(new Error("Only disposable loopback HTTP is allowed in this proof"));
};
