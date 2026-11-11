/**
 * Cross-origin access for the standalone Ambassador site (providia-ambassador). Only the ambassador and ambassador-admin API paths are opened,
 * only to origins listed in AMBASSADOR_APP_ORIGINS (default: the production ambassador site), and only for Bearer-token calls: credentials
 * (cookies) are NEVER allowed cross-origin, so a visitor's ambient session on providia.app cannot be used by another site.
 */
export const DEFAULT_AMBASSADOR_ORIGINS = ["https://providia-ambassador.vercel.app"];

const PATHS = [/^\/api\/partners\/ambassadors(\/|$)/, /^\/api\/partners\/admin\/(ambassadors|campaigns|resources|missions|commissions|notifications)(\/|$)/, /^\/api\/admin\/ambassadors\/[0-9a-f-]{36}(\/|$)/, /^\/api\/admin\/commissions(\/|$)/];

export const ambassadorOrigins = (env: string | undefined = process.env.AMBASSADOR_APP_ORIGINS): string[] => {
  const list = (env ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter((s) => /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(s) || /^http:\/\/localhost(:\d+)?$/.test(s));
  return list.length ? list : DEFAULT_AMBASSADOR_ORIGINS;
};

export function corsHeaders(pathname: string, origin: string | null, allowed: string[] = ambassadorOrigins()): Record<string, string> | null {
  if (!origin || !PATHS.some((p) => p.test(pathname)) || !allowed.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}
