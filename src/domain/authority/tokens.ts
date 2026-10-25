import { createHash } from "node:crypto";

/** Deterministic JSON: object keys sorted, so the same data always hashes the same. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`).join(",")}}`;
}

export const sha256Hex = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** Fingerprint of a fact: changes when its ref, value or check date changes. 32 hex characters. */
export const factFingerprint = (ref: string, value: string | null, checkedAt: string | null): string => sha256Hex(stableStringify([ref, value, checkedAt])).slice(0, 32);

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/**
 * The factual tokens of a piece of text: every number (commas stripped, leading zeros dropped), currency symbol, percent sign,
 * month name and URL. This is the unit the claim validator compares. It is deliberately about *values* (dates, amounts, counts,
 * links): those are what an AI rewrite or a bad template would corrupt or invent.
 */
export function factualTokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const url of text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? []) out.add(`url:${url.replace(/[.,;:!?]+$/, "").replace(/\/+$/, "").toLowerCase()}`);
  const noUrls = text.replace(/https?:\/\/[^\s<>"')\]]+/gi, " ");
  for (const n of noUrls.match(/\d[\d,]*(?:\.\d+)?/g) ?? []) {
    const cleaned = n.replace(/,/g, "").replace(/\.$/, "");
    const num = Number(cleaned);
    out.add(`n:${Number.isFinite(num) ? String(num) : cleaned}`);
  }
  for (const c of noUrls.match(/[$€£₦¥₹%]/g) ?? []) out.add(`c:${c}`);
  for (const w of noUrls.toLowerCase().match(/[a-z]+/g) ?? []) {
    // "may" is also a verb: it only counts as the month when it sits next to a day number.
    if (w === "may") {
      if (/\b\d{1,2}(?:st|nd|rd|th)?\s+may\b|\bmay\s+\d{1,2}\b/i.test(noUrls)) out.add("m:may");
    } else if (MONTHS.includes(w)) out.add(`m:${w}`);
  }
  return out;
}

export const tokenSetEquals = (a: Set<string>, b: Set<string>): boolean => a.size === b.size && [...a].every((t) => b.has(t));

/** Tokens of several strings, unioned. */
export function unionTokens(texts: Array<string | null | undefined>): Set<string> {
  const out = new Set<string>();
  for (const t of texts) if (t) for (const tok of factualTokens(t)) out.add(tok);
  return out;
}
