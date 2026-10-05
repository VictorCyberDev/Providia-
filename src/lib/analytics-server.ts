/** Server helpers for the analytics collector (/api/t). */
/** Collapse private ids so pages group together (scholarship slugs are kept: they're public and useful). */
export function normalisePath(p: string): string {
  const path = (p.split(/[?#]/)[0] || "/").slice(0, 200);
  return path
    .replace(/^\/r\/[^/]+/, "/r/:token")
    .replace(/^\/join\/[^/]+/, "/join/:code")
    .replace(/^\/app\/applications\/[^/]+/, "/app/applications/:id")
    .replace(/^\/app\/letters\/(?!new$)[^/]+/, "/app/letters/:id");
}

export function device(ua: string) {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "desktop";
}
export function browser(ua: string) {
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/edg\//i.test(ua)) return "Edge";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/safari/i.test(ua)) return "Safari";
  return "Other";
}

/** Daily: drop visit records older than 13 months. */
export async function purgeOldAnalytics(): Promise<boolean> {
  const { adminDb } = await import("@/lib/collector/db");
  const { error } = await adminDb().from("analytics_events").delete().lt("at", new Date(Date.now() - 395 * 86_400_000).toISOString());
  return !error;
}
