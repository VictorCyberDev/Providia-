import type { ProviderSupport } from "@/domain/pricing/pricing";

/**
 * Payment provider abstraction. Paystack is the only provider with an account today; this layer exists so a second provider can be added
 * by implementing the interface and listing its currencies, without touching pricing or checkout. Support is CONFIGURATION, never an
 * assumption: a currency counts as supported only when the owner has enabled it on the provider account and listed it in the environment.
 */
export interface CheckoutRequest {
  user: { id: string; email: string };
  reference: string;
  amountMinor: number;
  currency: string;
  months: number;
  returnUrl: string;
  cancelUrl: string;
}
export interface ProviderTransaction { status: string; reference: string; amountMinor: number; currency: string; channel?: string; paidAt?: string; customerEmail?: string }

export interface PaymentProvider {
  id: string;
  /** ISO 4217 codes this provider may charge right now. */
  supportedCurrencies(): readonly string[];
  /** ISO-2 country codes the provider serves, or "*" when it does not restrict by country. */
  supportedCountries(): readonly string[] | "*";
  initializeCheckout(r: CheckoutRequest): Promise<{ url: string } | null>;
  verifyPayment(reference: string): Promise<ProviderTransaction | null>;
  /** Not every provider/product has these. Plus today is a one-off term purchase, so Paystack reports them as unsupported. */
  cancelSubscription?(id: string): Promise<{ ok: boolean; reason?: string }>;
  getSubscription?(id: string): Promise<unknown | null>;
}

/** Currencies enabled on the Paystack account, from PAYSTACK_CURRENCIES (comma separated). Defaults to NGN, the only one known to work. */
export function paystackCurrencies(env: Record<string, string | undefined> = process.env): string[] {
  const list = (env.PAYSTACK_CURRENCIES ?? "NGN").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{3}$/.test(s));
  return list.length ? [...new Set(list)] : ["NGN"];
}

export const providerSupport = (env: Record<string, string | undefined> = process.env): ProviderSupport[] => [{ provider: "paystack", currencies: paystackCurrencies(env) }];

/** Routing: the first registered provider that supports the currency. */
export function routeProvider(currency: string, providers: readonly Pick<PaymentProvider, "id" | "supportedCurrencies">[]): string | null {
  return providers.find((p) => p.supportedCurrencies().includes(currency))?.id ?? null;
}
