import { createHash } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { browser, device, normalisePath } from "@/lib/analytics-server";

/**
 * Analytics collector (cookieless). The visitor id is sha256(daily salt + IP + browser), so it can't be
 * linked across days or back to a person, and the IP itself is never stored. Bots are ignored.
 */
export const dynamic = "force-dynamic";
const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|curl|wget|python|axios|node-fetch|go-http/i;
const done = () => new Response(null, { status: 204 });
const clip = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);


export async function POST(request: Request) {
  if (!SUPABASE_ON) return done();
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua)) return done();
  const raw = await request.text().catch(() => "");
  if (raw.length > 2000) return done();
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return done();
  }
  const kind = b.k;
  if (kind !== "view" && kind !== "time" && kind !== "event") return done();
  const path = normalisePath(String(b.p ?? "/"));
  if (/^\/(admin|api)(\/|$)/.test(path)) return done();
  const ms = kind === "time" ? Math.round(Number(b.ms)) : null;
  if (kind === "time" && (!ms || ms < 500 || ms > 3_600_000)) return done();
  const name = kind === "event" ? clip(b.n, 40)?.replace(/[^a-z0-9_]/g, "") : null;
  if (kind === "event" && !name) return done();

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0]!.trim() || request.headers.get("x-real-ip") || "";
  const day = new Date().toISOString().slice(0, 10);
  const visitor = createHash("sha256").update(`${process.env.CRON_SECRET ?? ""}:${day}:${ip}:${ua}`).digest("base64url").slice(0, 22);
  const country = request.headers.get("x-vercel-ip-country");
  const u = (b.u ?? {}) as Record<string, unknown>;
  let referrer = clip(b.r, 200);
  try {
    if (referrer) referrer = new URL(referrer).hostname.replace(/^www\./, "");
  } catch {
    referrer = null;
  }

  await adminDb()
    .from("analytics_events")
    .insert({
      kind,
      visitor,
      path,
      name,
      ms,
      referrer: referrer && referrer !== "providia.app" ? referrer : null,
      utm_source: clip(u.s, 60)?.toLowerCase() ?? null,
      utm_medium: clip(u.m, 60)?.toLowerCase() ?? null,
      utm_campaign: clip(u.c, 80) ?? null,
      country: country && /^[A-Z]{2}$/.test(country) ? country : null,
      device: device(ua),
      browser: browser(ua),
      signed_in: b.si === true,
      plus: b.pl === true,
      standalone: b.sa === true,
    })
    .then(
      () => undefined,
      () => undefined,
    );
  return done();
}
