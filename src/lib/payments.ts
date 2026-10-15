/**
 * Whether Providia can take a real payment right now. Server-side only: it reads PAYSTACK_SECRET_KEY, answers a
 * boolean and never returns, logs or serialises the key.
 *
 * True only when the key is present and is a LIVE Paystack secret key ("sk_live_"). A test key ("sk_test_") does not
 * count, so a deployment cannot show the purchase path, or let /api/pay/start create a checkout, in test mode.
 *
 * This is the single gate: the checkout routes (PAYSTACK_ON in src/lib/paystack.ts) and the /pricing page both call it,
 * so what the page says cannot diverge from what checkout does. On Vercel an environment variable is fixed per
 * deployment, so changing the key needs a redeploy before this (and the prerendered /pricing page) changes.
 */
export function paymentsLive(): boolean {
  const key = process.env.PAYSTACK_SECRET_KEY;
  return typeof key === "string" && key.startsWith("sk_live_");
}
