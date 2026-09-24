/**
 * Honest authorship meter: tracks how many characters of the draft came from AI
 * suggestions. The user's own answers quoted verbatim count as theirs; anything
 * the user types counts as theirs; deletions remove AI and user text in proportion.
 */
const norm = (s: string) => s.trim().replace(/\s+/g, " ").replace(/[.!?…]+$/, "").toLowerCase();

export function quotedChars(text: string, answers: string[]): number {
  const t = text.replace(/\s+/g, " ").toLowerCase();
  let n = 0;
  for (const a of answers) {
    const k = norm(a);
    if (k.length >= 8 && t.includes(k)) n += k.length;
  }
  return n;
}

export function aiCharsFor(text: string, answers: string[]): number {
  return Math.max(0, text.length - quotedChars(text, answers));
}

export function trackEdit(prev: string, prevAi: number, next: string, source: "user" | "ai", answers: string[]): number {
  let p = 0;
  while (p < prev.length && p < next.length && prev[p] === next[p]) p++;
  let s = 0;
  while (s < prev.length - p && s < next.length - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;
  const removed = prev.length - p - s;
  const inserted = next.slice(p, next.length - s);
  const ratio = prev.length ? Math.min(1, prevAi / prev.length) : 0;
  let ai = prevAi - removed * ratio;
  if (source === "ai") ai += Math.max(0, inserted.length - quotedChars(inserted, answers));
  return Math.round(Math.max(0, Math.min(next.length, ai)));
}

/** Rounded to the nearest 5% so it reads as an estimate, not false precision. */
export function aiShare(text: string, aiChars: number): number {
  if (!text.length) return 0;
  return Math.round(((aiChars / text.length) * 100) / 5) * 5;
}
