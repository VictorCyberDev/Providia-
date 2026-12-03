/** Server-side payment gates. Never return, log, or serialise a payment key. */
const key = () => process.env.PAYSTACK_SECRET_KEY;
const testConfigurationRequested = () => process.env.PROVIDIA_PAYMENTS_MODE !== undefined;

/** Vercel preview/development are nonproduction; otherwise Next's Node environment applies. */
export function isProductionEnv(): boolean {
  const vercel = process.env.VERCEL_ENV;
  return vercel ? vercel === "production" : process.env.NODE_ENV === "production";
}

function httpsOrigin(value: string | undefined): URL | null {
  try {
    if (!value) return null;
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      url.pathname === "/" && !url.search && !url.hash ? url : null;
  } catch { return null; }
}

/**
 * Render runs the production Node build even for test-only services. This path
 * opts in only a separately named Render stage + separately declared Supabase
 * project. Hostnames come from service configuration, never request headers.
 */
function isolatedRenderSandbox(): boolean {
  if (process.env.PROVIDIA_PAYMENTS_MODE !== "render-test" ||
      process.env.RENDER !== "true" || process.env.VERCEL_ENV === "production") return false;
  const render = httpsOrigin(process.env.RENDER_EXTERNAL_URL);
  const site = httpsOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  const db = httpsOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const stagingDb = httpsOrigin(process.env.PROVIDIA_STAGING_SUPABASE_ORIGIN);
  const liveDb = httpsOrigin(process.env.PROVIDIA_PRODUCTION_SUPABASE_ORIGIN);
  if (!render || !site || !db || !stagingDb || !liveDb) return false;
  if (!/^providia-staging(?:-[a-z0-9][a-z0-9-]{0,29})?\.onrender\.com$/.test(render.hostname)) return false;
  if (site.origin !== render.origin && site.origin !== "https://staging.providia.app") return false;
  return db.origin === stagingDb.origin && db.origin !== liveDb.origin &&
    /^[a-z0-9-]+\.supabase\.co$/.test(db.hostname) && /^[a-z0-9-]+\.supabase\.co$/.test(liveDb.hostname);
}

/** Public copy only advertises real payments; an explicit sandbox never does. */
export function paymentsLive(): boolean {
  const k = key();
  return !testConfigurationRequested() && typeof k === "string" && k.startsWith("sk_live_");
}

export function checkoutOpen(): boolean {
  const k = key();
  // Missing or mistyped explicit sandbox inputs fail closed, even with a live key.
  if (testConfigurationRequested()) return isolatedRenderSandbox() && typeof k === "string" && k.startsWith("sk_test_");
  if (paymentsLive()) return true;
  return !isProductionEnv() && typeof k === "string" && k.startsWith("sk_test_");
}
