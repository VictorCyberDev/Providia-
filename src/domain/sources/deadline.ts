import { createHash } from "node:crypto";

/** Whitespace- and case-insensitive content fingerprint of readable page text. */
export const contentHash = (text: string) => createHash("sha256").update(text.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Does the page text state this calendar date? Matches ISO, "15 October 2026", "October 15, 2026", "15th Oct 2026" and
 * numeric dd/mm/yyyy or mm/dd/yyyy (either reading counts, because a numeric date is genuinely ambiguous).
 * Deterministic and conservative: a date it cannot recognise is "not found", never "found".
 */
export function deadlineAppearsInText(text: string, isoDate: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const t = text.toLowerCase();
  if (t.includes(isoDate)) return true;
  const full = MONTHS[mo - 1]!;
  const names = [full, full.slice(0, 3), ...(full === "september" ? ["sept"] : [])].map(esc).join("|");
  const day = `0?${d}(?:st|nd|rd|th)?`;
  const dm = new RegExp(`(?<!\\d)${day}\\s+(?:of\\s+)?(?:${names})\\.?,?\\s+${y}(?!\\d)`);
  const md = new RegExp(`(?:${names})\\.?\\s+${day},?\\s+${y}(?!\\d)`);
  if (dm.test(t) || md.test(t)) return true;
  const numeric = new RegExp(`(?<!\\d)(?:0?${d}[/.-]0?${mo}|0?${mo}[/.-]0?${d})[/.-]${y}(?!\\d)`);
  return numeric.test(t);
}
