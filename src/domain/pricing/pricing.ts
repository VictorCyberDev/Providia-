/**
 * The global pricing engine (pure). One price book, resolved on the server:
 *   market detection → currency → price-book row → provider support → quote (with an honest fallback).
 * The browser never supplies an amount. A quote carries the price version so a stale page cannot buy at an old price.
 */
export const COUNTRY_CURRENCY: Record<string, string> = {
  US: "USD", CA: "CAD", MX: "MXN", GB: "GBP", IE: "EUR", DE: "EUR", FR: "EUR", IT: "EUR", ES: "EUR", NL: "EUR", BE: "EUR", AT: "EUR", PT: "EUR", FI: "EUR", GR: "EUR", LU: "EUR", SK: "EUR", SI: "EUR", EE: "EUR", LV: "EUR", LT: "EUR", MT: "EUR", CY: "EUR", HR: "EUR",
  CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", AU: "AUD", NZ: "NZD", IN: "INR", PK: "PKR", BD: "BDT", LK: "LKR", NP: "NPR", SG: "SGD", MY: "MYR", PH: "PHP", ID: "IDR", TH: "THB", VN: "VND", JP: "JPY", KR: "KRW", CN: "CNY", HK: "HKD",
  NG: "NGN", GH: "GHS", KE: "KES", ZA: "ZAR", UG: "UGX", TZ: "TZS", RW: "RWF", EG: "EGP", ET: "ETB", ZM: "ZMW", MW: "MWK", BW: "BWP", NA: "NAD", SN: "XOF", CI: "XOF", BJ: "XOF", TG: "XOF", CM: "XAF", AE: "AED", SA: "SAR", TR: "TRY", BR: "BRL", AR: "ARS", CO: "COP", CL: "CLP",
};

/** Currencies that have no minor unit in everyday use; the price book stores integers in the currency's minor unit, formatting handles exponent. */
export const currencyForCountry = (country: string | null): string | null => (country && COUNTRY_CURRENCY[country.toUpperCase()]) || null;

export type MarketSource = "selected" | "billing" | "declared" | "account" | "signup_signal" | "edge" | "none";
export interface MarketInputs {
  selected?: string | null;
  billing?: string | null;
  declared?: string | null;
  account?: string | null;
  signupSignal?: string | null;
  edge?: string | null;
}
const iso = (c: string | null | undefined) => (c && /^[A-Za-z]{2}$/.test(c) && c.toUpperCase() !== "XX" && c.toUpperCase() !== "T1" ? c.toUpperCase() : null);

/** Conservative market detection. Browser locale and timezone are deliberately not inputs: they are not evidence of where someone lives or pays. */
export function detectMarket(i: MarketInputs): { country: string | null; source: MarketSource } {
  const order: Array<[MarketSource, string | null | undefined]> = [["selected", i.selected], ["billing", i.billing], ["declared", i.declared], ["account", i.account], ["signup_signal", i.signupSignal], ["edge", i.edge]];
  for (const [source, v] of order) {
    const c = iso(v);
    if (c) return { country: c, source };
  }
  return { country: null, source: "none" };
}

export interface PriceRow {
  id?: string;
  plan: string;
  market: string; // "*" or ISO-2
  currency: string;
  monthly_minor: number;
  annual_discount_bps: number;
  provider: string;
  billing_mode: "one_time_term" | "subscription";
  enabled: boolean;
  effective_from: string;
  effective_until: string | null;
  price_version: string;
  experiment_id: string | null;
}

/** What each provider can actually charge. Never assumed: it comes from configuration the owner sets after enabling currencies on the provider account. */
export interface ProviderSupport {
  provider: string;
  currencies: readonly string[];
}

export interface Quote {
  market: string | null;
  marketSource: MarketSource;
  currency: string;
  provider: string;
  billingMode: PriceRow["billing_mode"];
  priceVersion: string;
  experimentId: string | null;
  monthlyMinor: number;
  amountsMinor: Record<1 | 3 | 12, number>;
  /** Present when the buyer's own currency cannot be charged yet: the quote is in a supported currency instead. */
  fallback: { wantedCurrency: string; reason: "no_enabled_price" | "provider_unsupported" } | null;
  display: { monthly: string; byMonths: Record<1 | 3 | 12, string> };
}

export const MONTH_CHOICES = [1, 3, 12] as const;
export type MonthChoice = (typeof MONTH_CHOICES)[number];
export const asMonths = (v: unknown): MonthChoice => ((MONTH_CHOICES as readonly unknown[]).includes(v) ? (v as MonthChoice) : 1);

export function amountFor(row: Pick<PriceRow, "monthly_minor" | "annual_discount_bps">, months: MonthChoice): number {
  const gross = row.monthly_minor * months;
  return months === 12 ? Math.round((gross * (10_000 - row.annual_discount_bps)) / 10_000) : gross;
}

/** Locale-aware money. Amounts are integers in the currency's minor unit, so the exponent comes from Intl, never from a hard-coded 100. */
export function formatMoney(minor: number, currency: string, locale = "en"): string {
  try {
    const nf = new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" });
    const digits = nf.resolvedOptions().maximumFractionDigits ?? 2;
    const major = minor / 10 ** digits;
    const whole = Number.isInteger(major);
    return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol", minimumFractionDigits: whole ? 0 : digits, maximumFractionDigits: digits }).format(major);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}

const live = (r: PriceRow, now: Date) => r.enabled && Date.parse(r.effective_from) <= now.getTime() && (!r.effective_until || Date.parse(r.effective_until) > now.getTime());

export interface QuoteInput {
  book: readonly PriceRow[];
  providers: readonly ProviderSupport[];
  inputs: MarketInputs;
  /** The currency the platform falls back to when the buyer's own cannot be charged. Must itself be enabled and supported. */
  fallbackCurrency: string;
  now?: Date;
  locale?: string;
}

export function quote(q: QuoteInput): Quote | null {
  const now = q.now ?? new Date();
  const { country, source } = detectMarket(q.inputs);
  const supports = (provider: string, currency: string) => q.providers.some((p) => p.provider === provider && p.currencies.includes(currency));
  const usable = (r: PriceRow) => r.plan === "plus" && live(r, now) && supports(r.provider, r.currency);
  const rows = q.book.filter((r) => r.plan === "plus");
  const wanted = currencyForCountry(country);

  const pick = (currency: string, market: string | null): PriceRow | undefined => {
    const cands = rows.filter(usable).filter((r) => r.currency === currency);
    // A market-specific override beats the global row; newer effective date wins within a tier.
    const byDate = (a: PriceRow, b: PriceRow) => Date.parse(b.effective_from) - Date.parse(a.effective_from);
    return cands.filter((r) => market && r.market === market).sort(byDate)[0] ?? cands.filter((r) => r.market === "*").sort(byDate)[0];
  };

  let row = wanted ? pick(wanted, country) : undefined;
  let fallback: Quote["fallback"] = null;
  if (!row) {
    row = pick(q.fallbackCurrency, country);
    if (!row) return null;
    if (wanted && wanted !== row.currency) {
      const anyEnabled = rows.some((r) => r.currency === wanted && live(r, now));
      fallback = { wantedCurrency: wanted, reason: anyEnabled ? "provider_unsupported" : "no_enabled_price" };
    }
  }
  const amounts = { 1: amountFor(row, 1), 3: amountFor(row, 3), 12: amountFor(row, 12) } as Record<MonthChoice, number>;
  const f = (n: number) => formatMoney(n, row.currency, q.locale);
  return {
    market: country, marketSource: source, currency: row.currency, provider: row.provider, billingMode: row.billing_mode, priceVersion: row.price_version, experimentId: row.experiment_id,
    monthlyMinor: row.monthly_minor, amountsMinor: amounts, fallback,
    display: { monthly: f(row.monthly_minor), byMonths: { 1: f(amounts[1]), 3: f(amounts[3]), 12: f(amounts[12]) } },
  };
}

/** Checkout re-quotes on the server and compares to what the page showed. A different version or currency means the page is stale: stop, do not charge. */
export function checkoutGuard(fresh: Quote | null, shown: { priceVersion?: unknown; currency?: unknown } | null): { ok: true } | { ok: false; reason: "no_price" | "stale_price" | "currency_changed" } {
  if (!fresh) return { ok: false, reason: "no_price" };
  if (shown?.currency && shown.currency !== fresh.currency) return { ok: false, reason: "currency_changed" };
  if (shown?.priceVersion && shown.priceVersion !== fresh.priceVersion) return { ok: false, reason: "stale_price" };
  return { ok: true };
}
