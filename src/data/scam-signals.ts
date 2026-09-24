import type { ScamSignal, ScamSignalId } from "./types";

/** Scam Shield's six warning signs (ScamShield board 9.3). */
export const SCAM_SIGNALS: Record<ScamSignalId, ScamSignal> = {
  "asks-payment": { id: "asks-payment", label: "Asks for payment", explain: "Real scholarships don’t charge to apply, to “process” your file or to release an award." },
  "urgent-pressure": { id: "urgent-pressure", label: "Urgent deadline pressure", explain: "“Reply within 24 hours” is designed to stop you checking. Real deadlines are published weeks ahead." },
  "asks-bank-details": { id: "asks-bank-details", label: "Asks for bank details", explain: "No genuine scheme needs your bank login, card number or PIN to consider you." },
  "guarantees-win": { id: "guarantees-win", label: "Guarantees a win", explain: "No legitimate scheme can guarantee a win before assessing you." },
  "no-contact-info": { id: "no-contact-info", label: "No contact information", explain: "Real providers publish an official website and an institutional email address." },
  "not-listed-elsewhere": { id: "not-listed-elsewhere", label: "Not listed elsewhere", explain: "We couldn’t find it on any official government or university site." },
};

export const SCAM_SIGNAL_ORDER: ScamSignalId[] = ["asks-payment", "urgent-pressure", "asks-bank-details", "guarantees-win", "no-contact-info", "not-listed-elsewhere"];

/** Heuristic patterns for the /check tool. Automated checks can be wrong — the UI says so. */
export const SCAM_PATTERNS: Array<{ id: ScamSignalId; re: RegExp }> = [
  { id: "asks-payment", re: /\b(pay|payment|fee|registration|processing|charge|₦\s?\d|\$\s?\d|send\s+\d)/i },
  { id: "urgent-pressure", re: /\b(within\s+\d+\s*(hours?|hrs?|h)|24\s*hours|urgent|immediately|today only|last chance|act now|expires? (today|soon))\b/i },
  { id: "asks-bank-details", re: /\b(bank|acct|account (number|details)|card (number|details)|cvv|pin|bvn|otp)\b/i },
  { id: "guarantees-win", re: /\b(guarantee[d]?|congratulations|you (have been|were|are) (selected|chosen)|you('ve| have) won|100%)\b/i },
];

export function checkText(text: string): { matched: ScamSignalId[]; verdict: "scam" | "careful" | "clear" } {
  const t = text.trim();
  if (!t) return { matched: [], verdict: "clear" };
  const matched = SCAM_PATTERNS.filter((p) => p.re.test(t)).map((p) => p.id);
  const hasContact = /(https?:\/\/[^\s]+\.(edu|gov|ac\.[a-z]{2}|org)\b)|@[a-z0-9-]+\.(edu|gov|ac\.[a-z]{2}|org)\b/i.test(t);
  if (!hasContact) matched.push("no-contact-info");
  // "Not listed elsewhere" requires a lookup; in the demo it's flagged when other strong signals exist.
  if (matched.includes("asks-payment") || matched.includes("guarantees-win")) matched.push("not-listed-elsewhere");
  const uniq = Array.from(new Set(matched));
  const strong = uniq.filter((id) => id === "asks-payment" || id === "asks-bank-details" || id === "guarantees-win").length;
  const verdict = strong >= 1 && uniq.length >= 3 ? "scam" : uniq.length >= 2 ? "careful" : "clear";
  return { matched: uniq, verdict };
}
