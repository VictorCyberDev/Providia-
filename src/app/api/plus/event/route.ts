import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { quoteFor } from "@/lib/pricing/server";
import { json, readBody, sameOriginOk, sessionUser } from "@/lib/partners/http";

/**
 * POST /api/plus/event: records that an upgrade surface was shown, clicked or led to checkout. Anonymous visitors are allowed (no user id is
 * stored for them). Same-origin only, tiny body, closed vocabulary. payment_verified is NOT accepted here: only the payment webhook writes it.
 */
export const dynamic = "force-dynamic";
const body = z.object({ surface: z.string().regex(/^[a-z0-9_]{2,40}$/), event: z.enum(["price_view", "upgrade_impression", "upgrade_clicked", "checkout_started"]), context: z.string().max(80).optional(), variant: z.string().max(40).optional() });

export async function POST(request: Request) {
  if (!sameOriginOk(request)) return json({ ok: false }, 403);
  const parsed = await readBody(request, body, 1024);
  if (!parsed.ok) return parsed.response;
  try {
    const who = await sessionUser(request).catch(() => null);
    // Market, currency and price version come from the server's own quote, never from the browser.
    const q = await quoteFor(who?.id).catch(() => null);
    await adminDb().from("plus_surface_events").insert({ surface: parsed.data.surface, event: parsed.data.event, context: parsed.data.context ?? null, variant: parsed.data.variant ?? null, user_id: who?.id ?? null, market: q?.market ?? null, currency: q?.currency ?? null, price_version: q?.priceVersion ?? null });
  } catch {
    /* analytics must never break the page */
  }
  return json({ ok: true });
}
