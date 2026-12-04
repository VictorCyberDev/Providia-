const productionHosts = new Set(["providia-rsqp.onrender.com", "providia.onrender.com"]);
const stageOriginPattern = /^https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.onrender\.com$/;
export const STAGE_ROBOTS_HEADER = "noindex, nofollow, noarchive";

type Env = Readonly<Record<string, string | undefined>>;

/** Off unless deliberately configured; mismatched staging configuration must not build. */
export function stagingDiscovery(env: Env = process.env): boolean {
  const origin = env.PROVIDIA_STAGE_ORIGIN;
  if (origin === undefined) return false;
  if (
    !stageOriginPattern.test(origin) ||
    productionHosts.has(new URL(origin).hostname) ||
    env.RENDER !== "true" ||
    origin !== env.RENDER_EXTERNAL_URL ||
    origin !== env.NEXT_PUBLIC_SITE_URL
  ) {
    throw new Error("Staging discovery requires the same designated non-production Render origin in all three settings.");
  }
  return true;
}

/** Keep public stages crawlable enough to see the HTTP noindex header; never advertise their sitemap. */
export function stagingRobots() {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] } };
}
