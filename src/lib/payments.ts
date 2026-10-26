/**
 * Server-side payment gates. They read PAYSTACK_SECRET_KEY, answer booleans and never return, log or serialise the key.
 *
 * paymentsLive(): PUBLIC copy. True only when the key is present and is a LIVE Paystack secret key ("sk_live_"). A test
 * key never counts, so a page cannot offer a purchase path in test mode. The /pricing page uses this and nothing else.
 *
 * checkoutOpen(): the checkout API routes (PAYSTACK_ON in src/lib/paystack.ts). Production needs a live key, exactly as
 * paymentsLive(). Outside production (local development, Vercel preview) a test key ("sk_test_") also opens checkout, so
 * checkout can be tried without a live key. A test key can never open checkout in production.
 *
 * On Vercel an environment variable is fixed per deployment, so changing the key needs a redeploy before either answer
 * (or the prerendered /pricing page) changes.
 */
const key = () => process.env.PAYSTACK_SECRET_KEY;

/** Production means Vercel production when VERCEL_ENV is set (preview and development are not production), otherwise NODE_ENV. */
export function isProductionEnv(): boolean {
  const vercel = process.env.VERCEL_ENV;
  return vercel ? vercel === "production" : process.env.NODE_ENV === "production";
}

export function paymentsLive(): boolean {
  const k = key();
  return typeof k === "string" && k.startsWith("sk_live_");
}

export function checkoutOpen(): boolean {
  if (paymentsLive()) return true;
  const k = key();
  return !isProductionEnv() && typeof k === "string" && k.startsWith("sk_test_");
}
