/**
 * Deterministic assessment scorer. Pure: no I/O, no clock, no AI. A learner's answer is untrusted input of unknown
 * shape; a malformed answer scores zero and never throws. Answer keys live only on the server definition; use
 * `publicAssessment` to project what a browser may see.
 *
 * Adoptable by Learn: `scoreAssessment(def, answers)` returns score in [0,1], per-item results and pass/fail.
 */

export interface ItemBase {
  id: string;
  prompt: string;
  points?: number;
  /** Shown to the learner only after the attempt is scored. */
  explanation?: string;
}
export interface McqItem extends ItemBase { type: "mcq"; options: Array<{ id: string; text: string }>; correct: string }
export interface MultiItem extends ItemBase { type: "multi"; options: Array<{ id: string; text: string }>; correct: string[] }
export interface OrderItem extends ItemBase { type: "order"; options: Array<{ id: string; text: string }>; correct: string[] }
export interface NumericItem extends ItemBase { type: "numeric"; correct: number; tolerance: number; unit?: string }
export interface ShortItem extends ItemBase { type: "short"; accepted: string[]; patterns?: string[] }
export type ScoredItem = McqItem | MultiItem | OrderItem | NumericItem | ShortItem;

export interface AssessmentDef {
  id: string;
  version: string;
  title: string;
  skills: string[];
  /** Fraction of points (0..1) needed to pass. */
  threshold: number;
  items: ScoredItem[];
}

export interface ItemResult { id: string; correct: boolean; earned: number; possible: number }
export interface AssessmentResult { score: number; earned: number; possible: number; passed: boolean; threshold: number; items: ItemResult[] }

const MAX_TEXT = 500;

/** Lowercase, strip diacritics and edge punctuation, collapse whitespace. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[\s ]+/g, " ")
    .replace(/^[\s"'.,;:!?()[\]-]+|[\s"'.,;:!?()[\]-]+$/g, "")
    .trim();
}

const isStr = (v: unknown): v is string => typeof v === "string";

function correctFor(item: ScoredItem, answer: unknown): boolean {
  switch (item.type) {
    case "mcq":
      return isStr(answer) && answer === item.correct;
    case "multi": {
      if (!Array.isArray(answer) || !answer.every(isStr)) return false;
      const got = new Set(answer);
      return got.size === answer.length && got.size === item.correct.length && item.correct.every((c) => got.has(c));
    }
    case "order": {
      if (!Array.isArray(answer) || !answer.every(isStr) || answer.length !== item.correct.length) return false;
      return answer.every((a, i) => a === item.correct[i]);
    }
    case "numeric": {
      const n = typeof answer === "number" ? answer : isStr(answer) && answer.trim() !== "" ? Number(answer.trim().replace(/,/g, "")) : NaN;
      return Number.isFinite(n) && Math.abs(n - item.correct) <= item.tolerance + 1e-12;
    }
    case "short": {
      if (!isStr(answer) || answer.length > MAX_TEXT) return false;
      const norm = normalizeText(answer);
      if (norm === "") return false;
      if (item.accepted.some((a) => normalizeText(a) === norm)) return true;
      return (item.patterns ?? []).some((p) => {
        try {
          return new RegExp(p, "i").test(norm);
        } catch {
          return false;
        }
      });
    }
  }
}

export function scoreItem(item: ScoredItem, answer: unknown): ItemResult {
  const possible = item.points ?? 1;
  const correct = correctFor(item, answer);
  return { id: item.id, correct, earned: correct ? possible : 0, possible };
}

/** Answers are keyed by item id. Unknown keys are ignored; missing answers score zero. */
export function scoreAssessment(def: AssessmentDef, answers: Record<string, unknown>): AssessmentResult {
  const safe = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
  const items = def.items.map((it) => scoreItem(it, Object.prototype.hasOwnProperty.call(safe, it.id) ? safe[it.id] : undefined));
  const earned = items.reduce((s, r) => s + r.earned, 0);
  const possible = items.reduce((s, r) => s + r.possible, 0);
  const score = possible > 0 ? earned / possible : 0;
  return { score, earned, possible, passed: possible > 0 && score + 1e-12 >= def.threshold, threshold: def.threshold, items };
}

export interface PublicItem { id: string; type: ScoredItem["type"]; prompt: string; options?: Array<{ id: string; text: string }>; unit?: string; points: number }
export interface PublicAssessment { id: string; version: string; title: string; threshold: number; items: PublicItem[] }

/** What a browser may see before attempting: no keys, no accepted answers, no explanations. Ordering options are listed by id, not in answer order. */
export function publicAssessment(def: AssessmentDef): PublicAssessment {
  return {
    id: def.id,
    version: def.version,
    title: def.title,
    threshold: def.threshold,
    items: def.items.map((it) => ({
      id: it.id,
      type: it.type,
      prompt: it.prompt,
      points: it.points ?? 1,
      ...("options" in it ? { options: it.type === "order" ? [...it.options].sort((a, b) => a.id.localeCompare(b.id)) : it.options } : {}),
      ...(it.type === "numeric" && it.unit ? { unit: it.unit } : {}),
    })),
  };
}
