import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";
import { paystackCurrencies } from "@/lib/payments/provider";
import { clearPriceCache } from "@/lib/pricing/server";

export const dynamic = "force-dynamic";

/**
 * Commercial pricing control. GET: the price book, which currencies the payment provider is configured for, and payments by currency,
 * market and price version. POST: enable/disable a row, or add a NEW price version (existing rows are never edited in place, so every
 * historical payment stays interpretable). Every change is audited. A currency can only be enabled when the provider is configured for it.
 */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const [book, pays, surf] = await Promise.all([
    g.db.from("price_book").select("id, market, currency, monthly_minor, annual_discount_bps, provider, billing_mode, enabled, effective_from, effective_until, price_version, experiment_id, note").order("currency").order("price_version", { ascending: false }),
    g.db.from("payments").select("currency, commercial_market, price_version, amount_minor, amount_kobo, status, refunded_at").limit(50000),
    g.db.from("plus_surface_events").select("event, market, currency").limit(100000),
  ]);
  const by = new Map<string, { currency: string; market: string; priceVersion: string; payments: number; refunded: number; revenueMinor: number }>();
  for (const p of pays.data ?? []) {
    if (p.status !== "success") continue;
    const k = `${p.currency}|${p.commercial_market ?? "unknown"}|${p.price_version ?? "legacy"}`;
    const r = by.get(k) ?? { currency: p.currency as string, market: (p.commercial_market as string) ?? "unknown", priceVersion: (p.price_version as string) ?? "legacy", payments: 0, refunded: 0, revenueMinor: 0 };
    if (p.refunded_at) r.refunded++;
    else {
      r.payments++;
      r.revenueMinor += Number(p.amount_minor ?? p.amount_kobo ?? 0);
    }
    by.set(k, r);
  }
  const funnel = new Map<string, { currency: string; priceViews: number; clicks: number; checkouts: number; paid: number }>();
  for (const e of surf.data ?? []) {
    const k = (e.currency as string) ?? "unknown";
    const r = funnel.get(k) ?? { currency: k, priceViews: 0, clicks: 0, checkouts: 0, paid: 0 };
    if (e.event === "price_view") r.priceViews++;
    if (e.event === "upgrade_clicked") r.clicks++;
    if (e.event === "checkout_started") r.checkouts++;
    if (e.event === "payment_verified") r.paid++;
    funnel.set(k, r);
  }
  return Response.json({ book: book.data ?? [], providerCurrencies: { paystack: paystackCurrencies() }, payments: [...by.values()], funnel: [...funnel.values()] }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const actor = g.userId ?? "admin";
  const bad = (reason: string, status = 400) => Response.json({ reason }, { status, headers: noStore });
  const id = typeof b?.id === "string" && /^[0-9a-f-]{36}$/.test(b.id) ? b.id : null;
  if (b?.op === "set_enabled" && id && typeof b.enabled === "boolean") {
    const { data: row } = await g.db.from("price_book").select("currency, provider, enabled").eq("id", id).maybeSingle();
    if (!row) return bad("not-found", 404);
    if (b.enabled && !paystackCurrencies().includes(row.currency as string)) return bad("provider-not-configured-for-currency", 409);
    if (!b.enabled && row.enabled) {
      const { count } = await g.db.from("price_book").select("*", { count: "exact", head: true }).eq("enabled", true);
      if ((count ?? 0) <= 1) return bad("cannot-disable-last-price", 409);
    }
    await g.db.from("price_book").update({ enabled: b.enabled, updated_at: new Date().toISOString() }).eq("id", id);
    await audit(g.db, actor, b.enabled ? "price_enable" : "price_disable", "price_book", id, { currency: row.currency });
    clearPriceCache();
    return Response.json({ ok: true }, { headers: noStore });
  }
  if (b?.op === "new_version") {
    const currency = typeof b.currency === "string" ? b.currency.toUpperCase() : "";
    const market = typeof b.market === "string" && b.market ? b.market.toUpperCase() : "*";
    const version = typeof b.priceVersion === "string" ? b.priceVersion.trim().slice(0, 40) : "";
    const monthly = Math.round(Number(b.monthlyMinor));
    if (!/^[A-Z]{3}$/.test(currency) || !(market === "*" || /^[A-Z]{2}$/.test(market)) || !version || !(monthly > 0)) return bad("invalid");
    const note = typeof b.note === "string" ? b.note.slice(0, 500) : null;
    const { data, error } = await g.db.from("price_book").insert({ market, currency, monthly_minor: monthly, price_version: version, enabled: false, note }).select("id").single();
    if (error) return bad(error.code === "23505" ? "version-exists" : "error", error.code === "23505" ? 409 : 500);
    await audit(g.db, actor, "price_new_version", "price_book", data.id as string, { currency, market, version, monthly });
    clearPriceCache();
    return Response.json({ ok: true, id: data.id, note: "Created disabled. Enable it once the provider account can charge this currency." }, { headers: noStore });
  }
  return bad("bad-op");
}
