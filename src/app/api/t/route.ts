import { createHash } from "node:crypto";
import { adminDb } from "@/lib/collector/db";
import { SUPABASE_ON } from "@/lib/supabase/server";
import { browser, device, normalisePath } from "@/lib/analytics-server";

/**
 * Privacy-light first-party analytics collector. The visitor id is sha256(daily salt + IP + browser),
 * so it cannot be linked across days or back to a person, and the IP itself is never stored. A
 * client-generated session id may also be supplied; it lives only for the browser session and lets
 * Admin measure a real session funnel without introducing a persistent cross-day identifier.
 * Bots are ignored.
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

  const rawSession = clip(b.sid, 64);
  const sessionId = rawSession && /^[a-zA-Z0-9_-]{16,64}$/.test(rawSession) ? rawSession : null;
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
      session_id: sessionId,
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
  // Search demand, in aggregate only: the submitted term and whether it found anything (see growth_record_search_term:
  // it refuses terms that look like personal data and stores no account link; sensing suppresses terms under 5 visitors).
  if (kind === "event" && name === "search") {
    const q = clip(b.q, 80);
    const rc = Number.isFinite(Number(b.rc)) ? Number(b.rc) : null;
    if (q && rc !== null) await adminDb().rpc("growth_record_search_term", { p_term: q, p_zero: rc === 0, p_visitor: visitor, p_country: country && /^[A-Z]{2}$/.test(country) ? country : null }).then(() => undefined, () => undefined);
  }
  return done();
}
