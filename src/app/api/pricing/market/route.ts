import { cookies } from "next/headers";
import { COUNTRY_CURRENCY } from "@/domain/pricing/pricing";
import { sameOriginOk } from "@/lib/partners/http";

/**
 * POST {country: "GB" | null}: the visitor corrects the detected market. This changes which price-book row is QUOTED; the server re-quotes
 * at checkout and the price comes from the book, so correcting the market can never create a price that was not configured.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOriginOk(request)) return Response.json({ ok: false }, { status: 403 });
  const b = (await request.json().catch(() => null)) as { country?: string | null } | null;
  const jar = await cookies();
  if (b?.country === null) {
    jar.delete("pv_market");
    return Response.json({ ok: true, country: null });
  }
  const c = typeof b?.country === "string" ? b.country.toUpperCase() : "";
  if (!COUNTRY_CURRENCY[c]) return Response.json({ ok: false, error: "unknown_country" }, { status: 422 });
  jar.set("pv_market", c, { maxAge: 31_536_000, sameSite: "lax", secure: true, path: "/" });
  return Response.json({ ok: true, country: c });
}
