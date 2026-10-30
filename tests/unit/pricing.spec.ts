import { expect, test } from "@playwright/test";
import { amountFor, checkoutGuard, currencyForCountry, detectMarket, formatMoney, quote, type PriceRow } from "../../src/domain/pricing/pricing";

const NOW = new Date("2026-10-30T12:00:00Z");
const row = (o: Partial<PriceRow> = {}): PriceRow => ({ plan: "plus", market: "*", currency: "NGN", monthly_minor: 550000, annual_discount_bps: 0, provider: "paystack", billing_mode: "one_time_term", enabled: true, effective_from: "2026-01-01T00:00:00Z", effective_until: null, price_version: "v1", experiment_id: null, ...o });
const BOOK = [row(), row({ currency: "USD", monthly_minor: 449, enabled: false }), row({ currency: "GBP", monthly_minor: 349, enabled: false }), row({ currency: "EUR", monthly_minor: 399, enabled: false }), row({ currency: "INR", monthly_minor: 39900, enabled: false }), row({ currency: "KES", monthly_minor: 54900, enabled: false })];
const NGN_ONLY = [{ provider: "paystack", currencies: ["NGN"] }];
const ALL = [{ provider: "paystack", currencies: ["NGN", "USD", "GBP", "EUR", "INR", "KES"] }];
const enableAll = BOOK.map((r) => ({ ...r, enabled: true }));
const q = (country: string | null, o: { book?: PriceRow[]; providers?: typeof ALL } = {}) => quote({ book: o.book ?? BOOK, providers: o.providers ?? NGN_ONLY, inputs: { edge: country }, fallbackCurrency: "NGN", now: NOW })!;

test.describe("market detection", () => {
  test("follows the hierarchy and ignores junk", () => {
    expect(detectMarket({ selected: "gb", billing: "US", declared: "DE" })).toEqual({ country: "GB", source: "selected" });
    expect(detectMarket({ billing: "US", declared: "DE" })).toEqual({ country: "US", source: "billing" });
    expect(detectMarket({ declared: "DE", edge: "FR" })).toEqual({ country: "DE", source: "declared" });
    expect(detectMarket({ account: "IN", signupSignal: "PK", edge: "US" })).toEqual({ country: "IN", source: "account" });
    expect(detectMarket({ signupSignal: "PK", edge: "US" })).toEqual({ country: "PK", source: "signup_signal" });
    expect(detectMarket({ edge: "ke" })).toEqual({ country: "KE", source: "edge" });
    expect(detectMarket({ edge: "XX", billing: "ZZZ" })).toEqual({ country: null, source: "none" });
    expect(detectMarket({})).toEqual({ country: null, source: "none" });
  });
});

test.describe("price resolution", () => {
  test("today's account: only naira is enabled, so every market gets the existing naira price, with an honest fallback note", () => {
    for (const c of ["US", "GB", "DE", "NG", "GH", "KE", "ZA", "IN", "PH", "AU", "BR", null]) {
      const x = q(c);
      expect(x.currency).toBe("NGN");
      expect(x.monthlyMinor).toBe(550000);
      expect(x.provider).toBe("paystack");
    }
    expect(q("US").fallback).toEqual({ wantedCurrency: "USD", reason: "no_enabled_price" });
    expect(q("NG").fallback).toBeNull();
    expect(q(null).fallback).toBeNull();
  });
  test("an enabled price the provider cannot charge is not offered, and the reason is distinguishable", () => {
    const x = q("US", { book: enableAll, providers: NGN_ONLY });
    expect(x.currency).toBe("NGN");
    expect(x.fallback).toEqual({ wantedCurrency: "USD", reason: "provider_unsupported" });
  });
  test("with prices enabled and the provider supporting them, each market class gets its own currency", () => {
    const cases: Array<[string, string]> = [["US", "USD"], ["GB", "GBP"], ["DE", "EUR"], ["FR", "EUR"], ["KE", "KES"], ["IN", "INR"], ["NG", "NGN"]];
    for (const [country, currency] of cases) expect(q(country, { book: enableAll, providers: ALL }).currency).toBe(currency);
    // a market with no price row falls back to naira rather than failing
    expect(q("PH", { book: enableAll, providers: ALL })).toMatchObject({ currency: "NGN", fallback: { wantedCurrency: "PHP", reason: "no_enabled_price" } });
  });
  test("a market override beats the global row; an expired or future row is ignored; the newest version wins", () => {
    const book = [row(), row({ market: "GH", currency: "NGN", monthly_minor: 500000, price_version: "gh1" }), row({ price_version: "v0", monthly_minor: 1, effective_until: "2026-02-01T00:00:00Z" }), row({ price_version: "v9", monthly_minor: 9, effective_from: "2027-01-01T00:00:00Z" })];
    expect(q("GH", { book }).monthlyMinor).toBe(500000);
    expect(q("GH", { book }).priceVersion).toBe("gh1");
    expect(q("US", { book }).priceVersion).toBe("v1");
    expect(q("US", { book }).monthlyMinor).toBe(550000);
  });
  test("no usable price at all returns null instead of inventing one", () => {
    expect(quote({ book: BOOK.map((r) => ({ ...r, enabled: false })), providers: NGN_ONLY, inputs: { edge: "US" }, fallbackCurrency: "NGN", now: NOW })).toBeNull();
    expect(quote({ book: BOOK, providers: [], inputs: {}, fallbackCurrency: "NGN", now: NOW })).toBeNull();
  });
  test("amounts for 1, 3, 12 months come from the row; the annual discount is explicit", () => {
    expect(amountFor({ monthly_minor: 1000, annual_discount_bps: 0 }, 3)).toBe(3000);
    expect(amountFor({ monthly_minor: 1000, annual_discount_bps: 2000 }, 12)).toBe(9600);
    expect(amountFor({ monthly_minor: 1000, annual_discount_bps: 2000 }, 3)).toBe(3000);
    expect(q("NG").amountsMinor).toEqual({ 1: 550000, 3: 1650000, 12: 6600000 });
  });
  test("the server rejects a stale price version or a changed currency at checkout", () => {
    const fresh = q("NG");
    expect(checkoutGuard(fresh, { priceVersion: "v1", currency: "NGN" })).toEqual({ ok: true });
    expect(checkoutGuard(fresh, { priceVersion: "v0" })).toEqual({ ok: false, reason: "stale_price" });
    expect(checkoutGuard(fresh, { currency: "USD" })).toEqual({ ok: false, reason: "currency_changed" });
    expect(checkoutGuard(null, null)).toEqual({ ok: false, reason: "no_price" });
  });
});

test.describe("money formatting", () => {
  test("uses the currency's own exponent and symbol", () => {
    expect(formatMoney(449, "USD")).toBe("$4.49");
    expect(formatMoney(550000, "NGN")).toBe("₦5,500");
    expect(formatMoney(349, "GBP")).toBe("£3.49");
    expect(formatMoney(399, "EUR")).toBe("€3.99");
    expect(formatMoney(39900, "INR")).toMatch(/₹399/);
    expect(formatMoney(5000, "JPY")).toMatch(/¥5,000/);
    expect(formatMoney(1000, "USD")).toBe("$10");
    expect(currencyForCountry("de")).toBe("EUR");
    expect(currencyForCountry("ZZ")).toBeNull();
  });
});
