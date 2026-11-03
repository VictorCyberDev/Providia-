/**
 * Funding is ALWAYS shown in the official source currency. A local conversion may follow, clearly marked as an estimate.
 * Rates are passed in (src/data/rates.json is the existing source); this module never fetches or guesses a rate.
 */
export interface FundingAmount {
  amount: number;
  currency: string;
}

export interface FundingDisplay {
  primary: string;
  secondary?: string;
}

const SYMBOL: Record<string, string> = { USD: "$", GBP: "£", EUR: "€" };
const num = (n: number) => Math.round(n).toLocaleString("en-US");
const official = (n: number, cur: string) => `${SYMBOL[cur] ?? ""}${num(n)} ${cur}`;

/** `rates` = units of each currency per 1 USD (e.g. { NGN: 1500 }). */
export function formatFunding(f: FundingAmount, viewerCurrency?: string, rates?: Record<string, number>): FundingDisplay {
  const primary = official(f.amount, f.currency);
  if (!viewerCurrency || viewerCurrency === f.currency || !rates) return { primary };
  const from = f.currency === "USD" ? 1 : rates[f.currency];
  const to = viewerCurrency === "USD" ? 1 : rates[viewerCurrency];
  if (!from || !to) return { primary };
  const converted = (f.amount / from) * to;
  const shown = converted >= 1_000_000 ? `${Math.round(converted / 100_000) / 10} million` : num(Math.round(converted / 1000) * 1000 || converted);
  return { primary, secondary: `≈ ${shown} ${viewerCurrency} (estimate, not the official figure)` };
}
