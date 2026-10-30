import { cookies, headers } from "next/headers";
import { adminDb } from "@/lib/collector/db";
import { providerSupport } from "@/lib/payments/provider";
import { quote, type MarketInputs, type PriceRow, type Quote } from "@/domain/pricing/pricing";

/** Used only if the price book cannot be read: the one price that existed before the book, so checkout degrades to today's behaviour. */
const SEED: PriceRow[] = [{ plan: "plus", market: "*", currency: "NGN", monthly_minor: 550000, annual_discount_bps: 0, provider: "paystack", billing_mode: "one_time_term", enabled: true, effective_from: "2026-01-01T00:00:00Z", effective_until: null, price_version: "v1", experiment_id: null }];

let cache: { at: number; rows: PriceRow[] } | null = null;
export async function loadPriceBook(): Promise<PriceRow[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  try {
    const { data, error } = await adminDb().from("price_book").select("id, plan, market, currency, monthly_minor, annual_discount_bps, provider, billing_mode, enabled, effective_from, effective_until, price_version, experiment_id").eq("plan", "plus");
    if (!error && data?.length) {
      cache = { at: Date.now(), rows: data.map((r) => ({ ...r, monthly_minor: Number(r.monthly_minor) })) as PriceRow[] };
      return cache.rows;
    }
  } catch {
    /* fall through to the seed */
  }
  return SEED;
}
export const clearPriceCache = () => { cache = null; };

export const FALLBACK_CURRENCY = "NGN";

/** The inputs for market detection, gathered server-side. The browser can only contribute its own explicit correction (a cookie), never an amount. */
export async function marketInputs(userId?: string | null): Promise<MarketInputs> {
  const [h, jar] = await Promise.all([headers(), cookies()]);
  const out: MarketInputs = { edge: h.get("x-vercel-ip-country"), selected: jar.get("pv_market")?.value ?? null };
  if (userId) {
    try {
      const db = adminDb();
      const [p, s] = await Promise.all([db.from("profiles").select("country").eq("id", userId).maybeSingle(), db.from("signup_attribution").select("signup_country_signal").eq("user_id", userId).maybeSingle()]);
      out.declared = (p.data?.country as string | null) || null;
      out.signupSignal = (s.data?.signup_country_signal as string | null) || null;
    } catch {
      /* detection continues with what it has */
    }
  }
  return out;
}

export async function quoteFor(userId?: string | null, override?: MarketInputs): Promise<Quote | null> {
  const [book, inputs] = await Promise.all([loadPriceBook(), override ? Promise.resolve(override) : marketInputs(userId)]);
  return quote({ book, providers: providerSupport(), inputs, fallbackCurrency: FALLBACK_CURRENCY });
}
