import { createHash } from "node:crypto";
import { OBSERVED_FACT_KEYS, type FactSet, type NormalizedFact, type ObservedFactKey } from "./types";
import { normalizeSourceUrl } from "./url";

/**
 * Deterministic fact extraction from a fetched page. No AI, no scoring: a rule either matches or the fact stays
 * unknown. Conservative by design. A date with no year, a numeric date that could be read two ways, two different
 * deadlines on one page, or both "open" and "closed" wording yield NO value (listed in `ambiguous`), never a guess.
 */

export const FACT_EXTRACTOR_VERSION = "facts-2";

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_ALT = [...MONTHS, ...MONTHS.map((m) => m.slice(0, 3)), "sept"].sort((a, b) => b.length - a.length).join("|");
const monthIndex = (name: string): number => {
  const n = name.toLowerCase().replace(/\.$/, "");
  const i = MONTHS.findIndex((m) => m === n || m.slice(0, 3) === n || (n === "sept" && m === "september"));
  return i + 1;
};

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

const DATE_RE = new RegExp(
  [
    String.raw`(?<iso>(?<![\d-])\d{4}-\d{2}-\d{2}(?!\d))`,
    String.raw`(?<dmy>(?<!\d)(?<d1>\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(?<m1>${MONTH_ALT})\.?,?\s+(?<y1>\d{4})(?!\d))`,
    String.raw`(?<mdy>(?<m2>${MONTH_ALT})\.?\s+(?<d2>\d{1,2})(?:st|nd|rd|th)?,?\s+(?<y2>\d{4})(?!\d))`,
    String.raw`(?<num>(?<!\d)(?<n1>\d{1,2})[/.-](?<n2>\d{1,2})[/.-](?<y3>\d{4})(?!\d))`,
  ].join("|"),
  "i",
);

/** The first complete calendar date in `s`, as ISO. Null when none, or when a numeric date is genuinely ambiguous. */
export function firstDate(s: string): { iso: string; index: number } | null {
  const m = DATE_RE.exec(s);
  if (!m?.groups) return null;
  const g = m.groups;
  let out: string | null = null;
  if (g.iso) {
    const [y, mo, d] = g.iso.split("-").map(Number);
    out = iso(y!, mo!, d!);
  } else if (g.dmy) out = iso(Number(g.y1), monthIndex(g.m1!), Number(g.d1));
  else if (g.mdy) out = iso(Number(g.y2), monthIndex(g.m2!), Number(g.d2));
  else if (g.num) {
    const a = Number(g.n1);
    const b = Number(g.n2);
    const y = Number(g.y3);
    if (a === b) out = iso(y, b, a);
    else if (a > 12 && b <= 12) out = iso(y, b, a);
    else if (b > 12 && a <= 12) out = iso(y, a, b);
    else out = null; // dd/mm vs mm/dd: unknown stays unknown
  }
  return out ? { iso: out, index: m.index } : null;
}

const DEADLINE_KW = /\b(?:(?:application|submission|closing|final)\s+deadline|deadline|closing\s+date|applications?\s+close[sd]?\s+(?:on|by)?|closes?\s+(?:on|at)?|clos(?:ing)\s+on|apply\s+by|due\s+(?:date|by)|last\s+date(?:\s+to\s+apply)?|must\s+be\s+(?:received|submitted)\s+by|submit(?:ted)?\s+by)\b/gi;
const OPENS_KW = /\b(?:applications?\s+(?:open|opens|opening)(?:\s+(?:on|from))?|opens?\s+(?:on|from)|opening\s+date|open\s+from|call\s+opens?(?:\s+on)?)\b/gi;

const WINDOW = 70;

function datesAfter(text: string, kw: RegExp, skip?: RegExp): Array<{ iso: string; snippet: string }> {
  const out: Array<{ iso: string; snippet: string }> = [];
  kw.lastIndex = 0;
  for (const m of text.matchAll(kw)) {
    const start = m.index! + m[0].length;
    const after = text.slice(start, start + WINDOW).split("\n")[0]!;
    if (skip?.test(m[0])) continue;
    const d = firstDate(after);
    if (!d) continue;
    // The date must follow the keyword closely, not after another clause.
    if (/[.;]\s+[A-Z]/.test(after.slice(0, d.index))) continue;
    const s0 = Math.max(0, m.index! - 20);
    out.push({ iso: d.iso, snippet: text.slice(s0, start + d.index + 24).replace(/\s+/g, " ").trim().slice(0, 160) });
  }
  return out;
}

const CLOSED_RE = [
  // A standalone provider suspension means not accepting applications now, not an expired deadline.
  // Require the whole present-tense notice rather than matching historical or conditional prose.
  /^[ \t]*applications[ \t]+(?:are[ \t]+(?:temporarily[ \t]+)?|have[ \t]+been[ \t]+)suspended[ \t]+until[ \t]+further[ \t]+notice[.!]?[ \t]*$/im,
  /\bapplications?\s+(?:are\s+|is\s+|have\s+been\s+|has\s+been\s+)?(?:now\s+)?closed\b/i,
  /\b(?:this|the)\s+(?:call|programme|program|scholarship|fellowship|grant|competition|opportunity|round|cycle)\s+(?:is\s+|has\s+)?(?:now\s+)?closed\b/i,
  /\bno\s+longer\s+(?:accepting|taking|receiving)\s+applications?\b/i,
  /\b(?:the\s+)?(?:application\s+)?deadline\s+has\s+(?:now\s+)?passed\b/i,
  /\bapplications?\s+(?:for\s+this\s+\w+\s+)?(?:have\s+)?closed\b/i,
  /\bcall\s+(?:for\s+applications\s+)?(?:is\s+)?closed\b/i,
];
const OPEN_RE = [
  /\b(?:now\s+)?accepting\s+applications?\b/i,
  /\bapplications?\s+(?:are\s+|is\s+)?now\s+open\b/i,
  /\bapplications?\s+(?:are\s+|is\s+)open(?!\s+(?:on|from|in|soon|later))\b/i,
  /\bthe\s+call\s+is\s+open\b/i,
];
const NEGATED = /\b(?:not|never|no\s+longer|will\s+be|until|before|once|when|if)\s+(?:\w+\s+){0,2}$/i;

function phraseHit(text: string, res: RegExp[]): string | null {
  for (const re of res) {
    const m = re.exec(text);
    if (!m) continue;
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (NEGATED.test(before)) continue;
    return text.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).replace(/\s+/g, " ").trim().slice(0, 160);
  }
  return null;
}

export function fingerprintFact(key: ObservedFactKey, value: string): string {
  return createHash("sha256").update(JSON.stringify({ k: key, v: value })).digest("hex");
}

function fact(key: ObservedFactKey, value: string, method: NormalizedFact["evidence"]["method"], snippet: string): NormalizedFact {
  return { key, value, fingerprint: fingerprintFact(key, value), evidence: { method, snippet } };
}

/** Anchors in the readable part of the page (navigation, header, footer, forms and scripts removed). */
export function mainRegionLinks(html: string, baseUrl: string): Array<{ url: string; text: string }> {
  const region = (html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? html).replace(/<(script|style|noscript|svg|nav|header|footer|form|aside|iframe)[\s\S]*?<\/\1>/gi, " ");
  const out: Array<{ url: string; text: string }> = [];
  for (const m of region.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u: URL;
    try {
      u = new URL(m[1]!.replace(/&amp;/g, "&"), baseUrl);
    } catch {
      continue;
    }
    if (u.protocol !== "https:" || u.username || u.password) continue;
    out.push({ url: u.toString(), text: m[2]!.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) });
  }
  return out;
}

const APPLY_TEXT = /^(?:apply(?:\s+(?:now|here|online|today))?|start\s+(?:your\s+)?application|begin\s+(?:your\s+)?application|submit\s+(?:your\s+|an\s+)?application|(?:online\s+)?application\s+(?:portal|form|link))\b/i;
const APPLY_PATH = /\/(?:apply|apply-now|applications?|application-form)\/?$/i;

export type ExtractInput = { text: string; html?: string; baseUrl: string };

export function extractFacts(input: ExtractInput): FactSet {
  const { text, html, baseUrl } = input;
  const facts: FactSet["facts"] = {};
  const ambiguous: ObservedFactKey[] = [];
  const settle = (key: ObservedFactKey, hits: Array<{ iso: string; snippet: string }>) => {
    const distinct = new Set(hits.map((h) => h.iso));
    if (distinct.size === 1) facts[key] = fact(key, hits[0]!.iso, "keyword_date", hits[0]!.snippet);
    else if (distinct.size > 1) ambiguous.push(key);
  };
  settle("deadline", datesAfter(text, DEADLINE_KW));
  settle("opens_on", datesAfter(text, OPENS_KW));

  const closed = phraseHit(text, CLOSED_RE);
  const open = phraseHit(text, OPEN_RE);
  if (closed && open) ambiguous.push("status");
  else if (closed) facts.status = fact("status", "closed", "phrase", closed);
  else if (open) facts.status = fact("status", "open", "phrase", open);

  if (html) {
    const found = new Map<string, string>();
    for (const l of mainRegionLinks(html, baseUrl)) {
      let u: URL;
      try {
        u = new URL(l.url);
      } catch {
        continue;
      }
      if (APPLY_TEXT.test(l.text) || APPLY_PATH.test(u.pathname)) found.set(normalizeSourceUrl(l.url), l.text || u.pathname);
    }
    if (found.size === 1) {
      const [url, label] = [...found.entries()][0]!;
      facts.application_url = fact("application_url", url, "link", `link "${label}" -> ${url}`.slice(0, 200));
    } else if (found.size > 1) ambiguous.push("application_url");
  }
  return { facts, ambiguous };
}

/** Fingerprint of the whole normalized fact set: changes only when a fact (or its absence/ambiguity) changes. */
export function factSetFingerprint(set: FactSet): string {
  const parts = OBSERVED_FACT_KEYS.map((k) => `${k}=${set.facts[k]?.fingerprint ?? (set.ambiguous.includes(k) ? "ambiguous" : "")}`);
  return createHash("sha256").update(parts.join("|")).digest("hex");
}
