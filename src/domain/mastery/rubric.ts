import { z } from "zod";
import { normalizeText } from "./scorer";

/**
 * Rubrics and the deterministic checks computed by server code over a submission.
 *
 * A rubric has two kinds of criteria:
 *   checks   deterministic, computed here. `required` checks are HARD: if one fails nothing can be accepted.
 *            A check flagged `independent` verifies a property of the artifact itself against ground truth or a
 *            structural rule (a computed answer, a schema, internal consistency). Presence and length checks are never
 *            independent: they only show effort, not correctness.
 *   judged   criteria a person or an AI evaluator scores 0..1. An AI score is only ever a PROPOSAL (see policy.ts).
 *
 * Submissions are untrusted JSON. Every check tolerates any shape and returns passed:false rather than throwing.
 */

export const SKILL_ID = /^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,63}$/);
const path = z.string().min(1).max(200);

const base = { id, label: z.string().min(1).max(200), required: z.boolean().default(true), independent: z.boolean().default(false), weight: z.number().positive().max(10).default(1) };

const assertion = z.object({
  path: z.string().min(1).max(200),
  op: z.enum(["exists", "min_count", "any_eq", "all_eq", "any_in", "all_in", "gte", "lte", "any_matches"]),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.union([z.string(), z.number()]))]).optional(),
});
export type JsonAssertion = z.infer<typeof assertion>;

export const checkSchema = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("present"), path }),
  z.object({ ...base, kind: z.literal("min_words"), path, min: z.number().int().min(1).max(5000) }),
  z.object({ ...base, kind: z.literal("sections"), path, sections: z.array(z.string().min(1).max(80)).min(1).max(20) }),
  z.object({ ...base, kind: z.literal("regex"), path, pattern: z.string().min(1).max(200), mustMatch: z.boolean().default(true) }),
  z.object({ ...base, kind: z.literal("contains_all"), path, terms: z.array(z.string().min(1).max(80)).min(1).max(30), minCount: z.number().int().min(1).max(30).optional() }),
  z.object({ ...base, kind: z.literal("numeric_close"), path, expected: z.number(), tolerance: z.number().min(0) }),
  z.object({ ...base, kind: z.literal("equals"), path, expected: z.union([z.string(), z.number(), z.boolean()]) }),
  z.object({ ...base, kind: z.literal("set_equals"), path, expected: z.array(z.string()).min(1).max(50) }),
  /** Test-case style: the answer is a map caseId -> value; the fraction matching `expected` must reach `minCorrect`. */
  z.object({ ...base, kind: z.literal("cases"), path, expected: z.record(z.string(), z.string()), minCorrect: z.number().min(0).max(1) }),
  /** The value at `path` is a string containing JSON; every assertion must hold over the parsed document. */
  z.object({ ...base, kind: z.literal("json_assert"), path, assertions: z.array(assertion).min(1).max(30) }),
  /** The JSON at `path` reports {correct,total,reported}; reported must equal correct/total within tolerance and total >= minTotal. */
  z.object({ ...base, kind: z.literal("ratio_consistent"), path, minTotal: z.number().int().min(1).max(10000), tolerance: z.number().min(0).max(0.5) }),
  z.object({ ...base, kind: z.literal("links"), path, min: z.number().int().min(1).max(10) }),
  /** Anti-padding: the text at `path` must use at least `min` different words (case and punctuation ignored). Effort only. */
  z.object({ ...base, kind: z.literal("min_distinct_words"), path, min: z.number().int().min(1).max(2000) }),
  /** Anti-copy: every non-empty string inside the object (or array) at `path` must differ from the others once normalised, and at least `min` must exist. Effort only. */
  z.object({ ...base, kind: z.literal("distinct"), path, min: z.number().int().min(2).max(30) }),
]);
export type Check = z.infer<typeof checkSchema>;

export const judgedSchema = z.object({
  id,
  label: z.string().min(1).max(200),
  /** What a strong answer shows. Given to the evaluator verbatim and shown to the learner. */
  descriptor: z.string().min(10).max(600),
  /** Minimum score 0..1 this criterion must reach. */
  minScore: z.number().min(0).max(1).default(0.6),
  weight: z.number().positive().max(10).default(1),
});
export type JudgedCriterion = z.infer<typeof judgedSchema>;

export const rubricSchema = z
  .object({
    id,
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    checks: z.array(checkSchema).min(1).max(60),
    judged: z.array(judgedSchema).max(10).default([]),
    /** Weighted mean of judged scores must reach this. */
    judgedMean: z.number().min(0).max(1).default(0.7),
  })
  .superRefine((r, ctx) => {
    const ids = [...r.checks.map((c) => c.id), ...r.judged.map((j) => j.id)];
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "criterion ids must be unique" });
    for (const c of r.checks) {
      if (c.independent && !c.required) ctx.addIssue({ code: "custom", message: `independent check ${c.id} must be required` });
      if (c.independent && (c.kind === "present" || c.kind === "min_words" || c.kind === "sections" || c.kind === "links" || c.kind === "min_distinct_words" || c.kind === "distinct"))
        ctx.addIssue({ code: "custom", message: `${c.kind} checks show effort, not correctness, and cannot be independent (${c.id})` });
    }
  });
export type Rubric = z.infer<typeof rubricSchema>;

export interface CheckResult { id: string; label: string; required: boolean; independent: boolean; weight: number; passed: boolean; detail: string }

// ---------- value access ----------

const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

/** Resolve a dotted path with optional `[*]` wildcard segments. Returns every value found (possibly none). */
export function resolvePath(root: unknown, p: string): unknown[] {
  let cur: unknown[] = [root];
  for (const raw of p.split(".")) {
    const wild = raw.endsWith("[*]");
    const key = wild ? raw.slice(0, -3) : raw;
    if (FORBIDDEN.has(key)) return [];
    const next: unknown[] = [];
    for (const v of cur) {
      let child: unknown = v;
      if (key !== "") {
        if (v && typeof v === "object" && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, key)) child = (v as Record<string, unknown>)[key];
        else continue;
      }
      if (wild) {
        if (Array.isArray(child)) next.push(...child);
      } else next.push(child);
    }
    cur = next;
  }
  return cur;
}
const first = (root: unknown, p: string): unknown => resolvePath(root, p)[0];
const asText = (v: unknown): string => (typeof v === "string" ? v : "");
const words = (s: string) => (s.trim() === "" ? 0 : s.trim().split(/\s+/).length);
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && v !== null && !Array.isArray(v) && Object.keys(v).length === 0);

function parseJson(v: unknown): unknown {
  if (typeof v !== "string" || v.length > 100_000) return undefined;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
}

function headings(md: string): string[] {
  return md
    .split("\n")
    .map((l) => /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(l)?.[1])
    .filter((x): x is string => !!x)
    .map(normalizeText);
}

function assertionHolds(doc: unknown, a: JsonAssertion): boolean {
  const vals = resolvePath(doc, a.path);
  switch (a.op) {
    case "exists":
      return vals.some((v) => !isEmpty(v));
    case "min_count":
      return typeof a.value === "number" && vals.filter((v) => !isEmpty(v)).length >= a.value;
    case "any_eq":
      return vals.some((v) => v === a.value);
    case "all_eq":
      return vals.length > 0 && vals.every((v) => v === a.value);
    case "any_in":
      return Array.isArray(a.value) && vals.some((v) => (a.value as Array<string | number>).includes(v as string | number));
    case "all_in":
      return Array.isArray(a.value) && vals.length > 0 && vals.every((v) => (a.value as Array<string | number>).includes(v as string | number));
    case "gte":
      return typeof a.value === "number" && vals.length > 0 && vals.every((v) => typeof v === "number" && v >= (a.value as number));
    case "lte":
      return typeof a.value === "number" && vals.length > 0 && vals.every((v) => typeof v === "number" && v <= (a.value as number));
    case "any_matches": {
      if (typeof a.value !== "string") return false;
      try {
        const re = new RegExp(a.value, "i");
        return vals.some((v) => typeof v === "string" && re.test(v));
      } catch {
        return false;
      }
    }
  }
}

function numberOf(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v.trim().replace(/,/g, "").replace(/%$/, ""));
  return NaN;
}

function run(c: Check, content: unknown): { passed: boolean; detail: string } {
  const v = first(content, c.path);
  switch (c.kind) {
    case "present":
      return isEmpty(v) ? { passed: false, detail: "missing" } : { passed: true, detail: "present" };
    case "min_words": {
      const n = words(asText(v));
      return { passed: n >= c.min, detail: `${n} words, need ${c.min}` };
    }
    case "sections": {
      const have = headings(asText(v));
      const missing = c.sections.filter((s) => !have.some((h) => h.includes(normalizeText(s))));
      return { passed: missing.length === 0, detail: missing.length ? `missing sections: ${missing.join(", ")}` : "all sections present" };
    }
    case "regex": {
      const t = regexSubject(asText(v));
      let hit = false;
      try {
        hit = new RegExp(c.pattern, "i").test(t);
      } catch {
        return { passed: false, detail: "invalid rubric pattern" };
      }
      return { passed: hit === c.mustMatch, detail: hit ? "pattern found" : "pattern not found" };
    }
    case "contains_all": {
      const t = normalizeText(asText(v));
      const found = c.terms.filter((x) => t.includes(normalizeText(x)));
      const need = c.minCount ?? c.terms.length;
      return { passed: found.length >= need, detail: `${found.length}/${c.terms.length} terms, need ${need}` };
    }
    case "numeric_close": {
      const n = numberOf(v);
      return { passed: Number.isFinite(n) && Math.abs(n - c.expected) <= c.tolerance + 1e-12, detail: Number.isFinite(n) ? "number checked against the data" : "not a number" };
    }
    case "equals": {
      const got = typeof v === "string" && typeof c.expected === "string" ? normalizeText(v) === normalizeText(c.expected) : v === c.expected;
      return { passed: got, detail: got ? "matches" : "does not match" };
    }
    case "set_equals": {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return { passed: false, detail: "expected a list" };
      const got = new Set(v as string[]);
      const ok = got.size === v.length && got.size === c.expected.length && c.expected.every((e) => got.has(e));
      return { passed: ok, detail: ok ? "set matches" : "set does not match" };
    }
    case "cases": {
      const m = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
      const keys = Object.keys(c.expected);
      const right = keys.filter((k) => Object.prototype.hasOwnProperty.call(m, k) && m[k] === c.expected[k]).length;
      const frac = keys.length ? right / keys.length : 0;
      return { passed: frac + 1e-12 >= c.minCorrect, detail: `${right}/${keys.length} cases correct, need ${Math.ceil(c.minCorrect * keys.length - 1e-9)}` };
    }
    case "json_assert": {
      const doc = parseJson(v);
      if (doc === undefined) return { passed: false, detail: "not valid JSON" };
      const bad = c.assertions.filter((a) => !assertionHolds(doc, a));
      return { passed: bad.length === 0, detail: bad.length ? `${bad.length} structural rule(s) failed: ${bad.map((a) => `${a.path} ${a.op}`).join("; ")}` : "all structural rules hold" };
    }
    case "ratio_consistent": {
      const doc = typeof v === "string" ? parseJson(v) : v;
      const o = doc && typeof doc === "object" && !Array.isArray(doc) ? (doc as Record<string, unknown>) : null;
      if (!o) return { passed: false, detail: "expected {correct,total,reported}" };
      const correct = numberOf(o.correct);
      const total = numberOf(o.total);
      const reported = numberOf(o.reported);
      if (![correct, total, reported].every(Number.isFinite) || total < c.minTotal || correct < 0 || correct > total) return { passed: false, detail: `needs at least ${c.minTotal} cases with valid counts` };
      const ok = Math.abs(correct / total - reported) <= c.tolerance + 1e-12;
      return { passed: ok, detail: ok ? "reported rate matches the counts" : "reported rate does not match the counts" };
    }
    case "min_distinct_words": {
      const uniq = new Set(normalizeText(asText(v)).split(/\s+/).filter(Boolean));
      return { passed: uniq.size >= c.min, detail: `${uniq.size} different words, need ${c.min}` };
    }
    case "distinct": {
      const vals = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v as Record<string, unknown>) : [];
      const texts = vals.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => normalizeText(x));
      const unique = new Set(texts);
      const ok = texts.length >= c.min && unique.size === texts.length;
      return { passed: ok, detail: texts.length < c.min ? `${texts.length} answers, need ${c.min}` : ok ? "every answer is different" : "two answers are the same text" };
    }
    case "links": {
      const raw = Array.isArray(v) ? v : typeof v === "string" ? v.split(/\s+/) : [];
      const ok = raw.filter((x) => typeof x === "string" && isSafeHttpsUrl(x));
      return { passed: ok.length >= c.min, detail: `${ok.length} valid https link(s), need ${c.min}` };
    }
  }
}

/**
 * The text a rubric regex is run against. Learner text is untrusted and authored patterns such as \s*\s* or \d+\s?(%|...) are quadratic on a
 * long unbroken run: 20,000 spaces cost about 0.7 s and 20,000 digits about 1.2 s of blocked server time per check. So runs of whitespace are
 * collapsed (a run that contained a line break stays a line break, so "." keeps stopping there) and a run of word characters is cut to 200
 * (no real word or number is longer). The result is linear for every pattern in the content. Capped at 20,000 characters.
 */
export function regexSubject(text: string): string {
  return text.slice(0, 20_000).replace(/\s{2,}/g, (m) => (m.includes("\n") ? "\n" : " ")).replace(/\w{200,}/g, (m) => m.slice(0, 200));
}

/** https only, no credentials, no private/loopback hosts. Links are shown to reviewers, never fetched by the server. */
export function isSafeHttpsUrl(s: string): boolean {
  if (s.length > 500) return false;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[")) return false;
  return true;
}

export function runChecks(rubric: Rubric, content: unknown): CheckResult[] {
  return rubric.checks.map((c) => {
    let r: { passed: boolean; detail: string };
    try {
      r = run(c, content);
    } catch {
      r = { passed: false, detail: "check could not be evaluated" };
    }
    return { id: c.id, label: c.label, required: c.required, independent: c.independent, weight: c.weight, passed: r.passed, detail: r.detail };
  });
}
