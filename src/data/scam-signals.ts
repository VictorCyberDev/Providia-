import type { ScamSignal, ScamSignalId } from "./types";

/** Scam Shield signal library. Weights sum into a 0–100 risk score. */
export const SCAM_SIGNALS: Record<ScamSignalId, ScamSignal> = {
  "upfront-fee": {
    id: "upfront-fee",
    label: "Asks for a fee to apply or to release the award",
    explain: "Genuine scholarships almost never charge you to apply, to 'process' your file or to release money you've won.",
    weight: 40,
  },
  "guaranteed-award": {
    id: "guaranteed-award",
    label: "Promises you're guaranteed to win",
    explain: "No real selection process can guarantee an outcome before assessing you.",
    weight: 25,
  },
  "bank-details-early": {
    id: "bank-details-early",
    label: "Wants bank or card details before any offer",
    explain: "Payment details are only ever needed after a written, verifiable offer — and never your PIN or password.",
    weight: 35,
  },
  "chat-only-contact": {
    id: "chat-only-contact",
    label: "Contact only through a personal messaging app",
    explain: "Real providers publish an official website and institutional email address. Chat-only contact is a common scam pattern.",
    weight: 20,
  },
  "urgency-pressure": {
    id: "urgency-pressure",
    label: "Extreme urgency (\"reply within 24 hours\")",
    explain: "Pressure to act immediately is designed to stop you checking. Legitimate deadlines are published well in advance.",
    weight: 15,
  },
  "free-email-domain": {
    id: "free-email-domain",
    label: "Uses a free webmail address, not an official domain",
    explain: "Universities and foundations email from their own domain. A free webmail address is a warning sign.",
    weight: 15,
  },
  "no-verifiable-provider": {
    id: "no-verifiable-provider",
    label: "Provider can't be independently verified",
    explain: "If you can't find the organisation through an independent search or official registry, don't share documents.",
    weight: 20,
  },
  "too-good-amount": {
    id: "too-good-amount",
    label: "Amount far above typical awards",
    explain: "Very large sums with few requirements are a classic lure.",
    weight: 10,
  },
};

/** Text patterns used by the /check tool (heuristic, client-side, demo). */
export const SCAM_PATTERNS: Array<{ id: ScamSignalId; re: RegExp }> = [
  { id: "upfront-fee", re: /\b(application|processing|registration|release|clearance|handling)\s+fee\b|\bpay\s+(a\s+)?(small\s+)?fee\b|\bfee\s+of\b/i },
  { id: "guaranteed-award", re: /\bguarantee(d)?\b|\b100%\s*(sure|success|approval)\b|\byou\s+have\s+(been\s+)?(won|selected)\b/i },
  { id: "bank-details-early", re: /\b(bank|account)\s+(details|number|login)\b|\bcard\s+(number|details)\b|\bcvv\b|\bpin\b/i },
  { id: "chat-only-contact", re: /\b(whatsapp|telegram|signal|dm\s+us|text\s+us)\b/i },
  { id: "urgency-pressure", re: /\bwithin\s+(24|48)\s*h(ours)?\b|\burgent(ly)?\b|\bimmediately\b|\blast\s+chance\b|\bact\s+now\b/i },
  { id: "free-email-domain", re: /@(gmail|yahoo|outlook|hotmail|aol|proton|icloud|mail)\.(com|net|me)\b/i },
  { id: "too-good-amount", re: /\$\s?\d{3},\d{3}|\b\d{3},\d{3}\s?(usd|eur|gbp)\b|\bmillion\b/i },
];

export function riskScore(ids: ScamSignalId[]): number {
  return Math.min(100, ids.reduce((n, id) => n + SCAM_SIGNALS[id].weight, 0));
}

export function riskLevel(score: number): { level: "low" | "medium" | "high"; label: string } {
  if (score >= 45) return { level: "high", label: "High risk" };
  if (score >= 20) return { level: "medium", label: "Be careful" };
  return { level: "low", label: "No obvious red flags" };
}
