"use client";
import { useEffect, useState } from "react";
import { authHeader } from "@/lib/supabase/client";

/** The localized quote from /api/pricing (resolved on the server). Display only: checkout re-quotes on the server. */
export interface PricingView {
  available: true;
  market: string | null;
  marketSource: string;
  currency: string;
  provider: string;
  billingMode: string;
  priceVersion: string;
  monthlyMinor: number;
  amountsMinor: Record<"1" | "3" | "12", number>;
  fallback: { wantedCurrency: string; reason: string } | null;
  display: { monthly: string; byMonths: Record<"1" | "3" | "12", string> };
}

let shared: Promise<PricingView | null> | null = null;
const load = (): Promise<PricingView | null> => {
  shared ??= (async () => {
    const res = await fetch("/api/pricing", { headers: await authHeader(), cache: "no-store" }).catch(() => null);
    if (!res?.ok) return null;
    const j = (await res.json().catch(() => null)) as PricingView | null;
    return j?.available ? j : null;
  })();
  return shared;
};
export const resetPricing = () => {
  shared = null;
};

export function usePricing(): { pricing: PricingView | null; loading: boolean } {
  const [pricing, setPricing] = useState<PricingView | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let off = false;
    void load().then((p) => {
      if (off) return;
      setPricing(p);
      setLoading(false);
    });
    return () => {
      off = true;
    };
  }, []);
  return { pricing, loading };
}

/** One neutral sentence about the checkout currency, only when the buyer's own currency cannot be charged yet. */
export function currencyNote(p: PricingView | null): string | null {
  if (!p?.fallback) return null;
  return `Checkout is in ${p.currency} for now. Your bank converts it to your currency.`;
}

export async function setMarket(country: string | null): Promise<boolean> {
  const res = await fetch("/api/pricing/market", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country }) }).catch(() => null);
  resetPricing();
  return Boolean(res?.ok);
}
