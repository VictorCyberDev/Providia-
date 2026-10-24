import { PLUS } from "@/lib/company";

/** Currency per country (for display of free-plan zero). Plus is billed in naira everywhere: ₦5,500 a month. */
const CURRENCY: Record<string, { code: string; symbol: string }> = {
  NG: { code: "NGN", symbol: "₦" },
  GH: { code: "GHS", symbol: "GH₵" },
  KE: { code: "KES", symbol: "KSh " },
  ZA: { code: "ZAR", symbol: "R" },
  UG: { code: "UGX", symbol: "USh " },
  TZ: { code: "TZS", symbol: "TSh " },
  RW: { code: "RWF", symbol: "FRw " },
  CM: { code: "XAF", symbol: "FCFA " },
  SN: { code: "XOF", symbol: "CFA " },
  CI: { code: "XOF", symbol: "CFA " },
  BJ: { code: "XOF", symbol: "CFA " },
  TG: { code: "XOF", symbol: "CFA " },
  EG: { code: "EGP", symbol: "E£" },
  ET: { code: "ETB", symbol: "Br " },
  ZM: { code: "ZMW", symbol: "K" },
  ZW: { code: "USD", symbol: "$" },
  MW: { code: "MWK", symbol: "MK " },
  BW: { code: "BWP", symbol: "P" },
  NA: { code: "NAD", symbol: "N$" },
  SL: { code: "SLE", symbol: "Le " },
  LR: { code: "LRD", symbol: "L$" },
  GM: { code: "GMD", symbol: "D" },
  GB: { code: "GBP", symbol: "£" },
  US: { code: "USD", symbol: "$" },
  CA: { code: "CAD", symbol: "CA$" },
  IN: { code: "INR", symbol: "₹" },
  DE: { code: "EUR", symbol: "€" },
  FR: { code: "EUR", symbol: "€" },
};

export function currencyFor(country: string) {
  const c = CURRENCY[country] ?? { code: "USD", symbol: "$" };
  const known = Boolean(CURRENCY[country]);
  return {
    ...c,
    price: PLUS.label,
    zero: `${c.symbol.trim()}0`,
    /** Plus is billed in naira; outside Nigeria the bank converts it. */
    note: country === "NG" || !known ? "Prices in naira (NGN)." : `Billed in naira (NGN). Your bank converts it to ${c.code}.`,
  };
}

export const CARD_LAST4 = "4821";
export const RECEIPT_ID = "PV-2026-000412";

export type PayMethod = "card" | "bank" | "momo" | "ussd";
export const PAY_METHODS: Array<{ id: PayMethod; title: string; sub: string; receipt: string }> = [
  { id: "card", title: "Card", sub: "Verve, Mastercard, Visa", receipt: `Card •••• ${CARD_LAST4}` },
  { id: "bank", title: "Bank transfer", sub: "We give you an account number to pay into", receipt: "Bank transfer" },
  { id: "momo", title: "Mobile money", sub: "Where available", receipt: "Mobile money" },
  { id: "ussd", title: "USSD", sub: "Dial a code from any phone", receipt: "USSD" },
];

export const FREE_FEATURES = ["All matches and articles", "5 recommendation letters a month (3 on official letterhead)", "3 AI statement drafts a month", "1 interview practice, 1 statement check and 1 CV polish a month", "Deadline reminder emails 7 and 2 days before", "Vault up to 10 documents", "Scam Shield"];
export const PLUS_FEATURES = ["No monthly limit on letters, all on your university’s official letterhead", "No monthly limit on AI drafts and refinements", "No monthly limit on interview practice with feedback", "No monthly limit on statement checks and CV polishing", "Extra reminders 14 days and 1 day before, and 8 matches a week", "No cap on Vault documents", "No ads"];
