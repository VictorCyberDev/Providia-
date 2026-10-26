import { validateAsset, type ValidateOptions } from "./trace";
import { factualTokens, tokenSetEquals } from "./tokens";
import type { AssetDraft, TextSegment, Violation } from "./types";

/**
 * AI wording polish (M20), behind a provider interface. It may only re-word text that is ALREADY traced; it can never add a fact.
 *
 * Three independent guards, because a language model is not trusted with truth:
 *  1. noNewFacts: the polished text must have EXACTLY the same factual tokens as the original (no number, date, amount, month or
 *     URL added, changed or dropped), no hype/guarantee wording, no newlines, bounded length.
 *  2. Traces, derived tokens and row data are never given to the polisher and are never changed by it.
 *  3. The whole asset is validated again after polishing. If the result fails, the UNPOLISHED asset is used.
 * Production wires no polisher by default: the compiler's own wording is already deterministic and traced.
 */
export interface WordingPolisher {
  polish(input: { text: string; role: "headline" | "summary" | "claim" }): Promise<string>;
}

const HYPE = /\b(guarantee[ds]?|guaranteed|100\s?%|will win|sure win|best ever|#1|number one|risk[- ]free|act now|hurry)\b/i;

export function noNewFacts(original: string, polished: string): { ok: boolean; reason?: string } {
  const t = polished.trim();
  if (!t) return { ok: false, reason: "empty" };
  if (/[\r\n]/.test(t)) return { ok: false, reason: "newline" };
  if (t.length > original.length * 1.5 + 30) return { ok: false, reason: "too long" };
  if (HYPE.test(t) && !HYPE.test(original)) return { ok: false, reason: "hype or guarantee wording" };
  if (!tokenSetEquals(factualTokens(original), factualTokens(t))) return { ok: false, reason: "factual tokens differ" };
  return { ok: true };
}

export interface PolishReport {
  draft: AssetDraft;
  polished: number;
  rejected: Array<{ id: string; reason: string }>;
  /** True when the polished asset failed validation and the original was kept. */
  revertedAll: boolean;
  violations: Violation[];
}

export async function polishAsset(draft: AssetDraft, polisher: WordingPolisher, opts: ValidateOptions = {}): Promise<PolishReport> {
  const rejected: Array<{ id: string; reason: string }> = [];
  let polished = 0;
  const run = async (seg: TextSegment, role: "headline" | "summary" | "claim"): Promise<TextSegment> => {
    if (seg.kind !== "claim") return seg; // labels are static compiler text
    let out: string;
    try {
      out = await polisher.polish({ text: seg.text, role });
    } catch {
      rejected.push({ id: seg.id, reason: "polisher error" });
      return seg;
    }
    const verdict = noNewFacts(seg.text, out);
    if (!verdict.ok) {
      rejected.push({ id: seg.id, reason: verdict.reason ?? "rejected" });
      return seg;
    }
    if (out.trim() !== seg.text) polished++;
    return { ...seg, text: out.trim() }; // traces and derived are carried over untouched
  };
  const next: AssetDraft = {
    ...draft,
    headline: await run(draft.headline, "headline"),
    summary: await run(draft.summary, "summary"),
    blocks: await Promise.all(draft.blocks.map(async (b) => ({ ...b, intro: b.intro ? await run(b.intro, "claim") : undefined }))),
  };
  const after = validateAsset(next, opts);
  if (!after.ok) return { draft, polished: 0, rejected, revertedAll: true, violations: after.violations };
  return { draft: next, polished, rejected, revertedAll: false, violations: [] };
}
