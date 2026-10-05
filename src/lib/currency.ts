"use client";
import { useSyncExternalStore } from "react";
import RATES from "@/data/rates.json";

/**
 * Currency switcher: amounts written in listings ("€992/month", "US$500", "₦1,000,000") are shown in the
 * viewer's chosen currency (US dollars by default) using the day's exchange rates (scripts/rates.mjs),
 * with the original amount kept alongside.
 */
export const CURRENCIES = [
  { code: "USD", symbol: "$", label: "US dollar" },
  { code: "GBP", symbol: "£", label: "British pound" },
  { code: "EUR", symbol: "€", label: "Euro" },
  { code: "NGN", symbol: "₦", label: "Nigerian naira" },
] as const;
export type Currency = (typeof CURRENCIES)[number]["code"];

const KEY = "pv:currency";
const listeners = new Set<() => void>();
let current: Currency | null = null;

function read(): Currency {
  if (current) return current;
  try {
    const v = localStorage.getItem(KEY);
    current = CURRENCIES.some((c) => c.code === v) ? (v as Currency) : "USD";
  } catch {
    current = "USD";
  }
  return current;
}

export function setCurrency(c: Currency) {
  current = c;
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

/** The chosen currency. Pages render in USD first (matches the server), then switch to the saved choice. */
export function useCurrency(): Currency {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    read,
    () => "USD" as Currency,
  );
}

const rates = RATES.rates as Record<string, number>;
export const RATES_DATE = RATES.updated;

const SYMBOL_CODE: Record<string, string> = { "US$": "USD", $: "USD", "A$": "AUD", "AU$": "AUD", "CA$": "CAD", C$: "CAD", "NZ$": "NZD", "S$": "SGD", "HK$": "HKD", "₦": "NGN", "£": "GBP", "€": "EUR", "₹": "INR", "₩": "KRW" };
const CODES = Object.keys(rates).join("|");
// "€992", "US$ 500", "A$43,100", "₦1m", "USD 30,900", "350,000 KRW"
const MONEY = new RegExp(
  `(US\\$|AU?\\$|CA\\$|C\\$|NZ\\$|S\\$|HK\\$|\\$|₦|£|€|₹|₩)\\s?(\\d[\\d,]*(?:\\.\\d+)?)(\\s?(?:k|m|million|bn|billion)\\b)?|\\b(${CODES})\\s?(\\d[\\d,]*(?:\\.\\d+)?)(\\s?(?:k|m|million|bn|billion)\\b)?|\\b(\\d[\\d,]*(?:\\.\\d+)?)(\\s?(?:k|m|million|bn|billion))?\\s?(${CODES})\\b`,
  "g",
);

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, million: 1e6, bn: 1e9, billion: 1e9 };

function format(amount: number, to: Currency): string {
  const sym = CURRENCIES.find((c) => c.code === to)!.symbol;
  const v = amount >= 1000 ? Math.round(amount / 10) * 10 : Math.round(amount);
  return `${sym}${v.toLocaleString("en-US")}`;
}

export type Piece = { text: string; converted?: { value: string; original: string } };

/** Splits text into plain parts and money parts converted into `to`. Unknown or same-currency amounts stay as written. */
export function convertText(text: string, to: Currency): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(MONEY)) {
    const [whole] = m;
    const code = m[1] ? SYMBOL_CODE[m[1]] : (m[4] ?? m[9]);
    const num = m[2] ?? m[5] ?? m[7];
    const scale = (m[3] ?? m[6] ?? m[8] ?? "").trim().toLowerCase();
    if (!code || !num || !rates[code] || !rates[to] || code === to) continue;
    const amount = (parseFloat(num.replace(/,/g, "")) * (SCALE[scale] ?? 1) * rates[to]!) / rates[code]!;
    if (!Number.isFinite(amount) || amount <= 0) continue;
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ text: whole, converted: { value: format(amount, to), original: whole.trim() } });
    last = m.index! + whole.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
