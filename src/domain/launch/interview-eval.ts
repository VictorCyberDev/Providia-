import { boundsOf, type InterviewFormat, type InterviewQuestion, type RubricCriterion } from "./interview";

/**
 * Deterministic evaluation of one practice answer against the question's rubric. Pure, no AI, no network.
 *
 * What the number means: COVERAGE of the points a strong answer includes (rubric markers, answer structure, specificity, length).
 * It is not a judgement that the answer is correct, and it is never skill evidence: nothing here can create or raise a
 * skill level. score = 0.7 x rubric coverage + 0.3 x structure, then caps for answers too short to judge, repeated filler and
 * keyword lists, so the score cannot be raised by stuffing words.
 */
export const EVAL_VERSION = "1.0.0";
export const CONTENT_SHARE = 0.7;
export const SHAPE_SHARE = 0.3;
export const STRONG_AT = 0.75;
export const ADEQUATE_AT = 0.4;

export type CriterionLevel = "strong" | "adequate" | "weak";
export type AnswerBand = "thorough" | "partial" | "thin" | "too-short";

export interface CriterionResult {
  id: string;
  label: string;
  weight: number;
  /** Share of this criterion's markers present, 0 to 1. */
  coverage: number;
  level: CriterionLevel;
  /** The rubric descriptor for the level reached. */
  descriptor: string;
  matched: string[];
  missing: string[];
}

export interface StructureResult {
  format: InterviewFormat;
  words: number;
  lengthOk: boolean;
  /** STAR elements, only for star questions. */
  star?: { situation: boolean; task: boolean; action: boolean; result: boolean };
  ownership: { firstPerson: number; collective: number; weOnly: boolean };
  specificity: { numbers: number; namedThings: number; ok: boolean };
  reasoning: boolean;
  example: boolean;
  /** 0 to 1. */
  score: number;
}

export interface InterviewEvaluation {
  evalVersion: string;
  questionId: string;
  /** Coverage, 0 to 1. Not a prediction of how an interviewer would rate the answer. */
  score: number;
  band: AnswerBand;
  criteria: CriterionResult[];
  structure: StructureResult;
  flags: string[];
  advice: string[];
  note: string;
}

export const COVERAGE_NOTE = "This shows how many of the expected points your answer covers. It does not check that what you said is correct, and it is not evidence of skill.";

/* ---------------- text handling ---------------- */

export const normalise = (t: string): string =>
  t
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^a-z0-9%$£€'\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const wordsOf = (norm: string): string[] => norm.split(" ").map((w) => w.replace(/^[-']+|[-']+$/g, "")).filter(Boolean);

function matches(any: string[], norm: string, tokens: string[]): string | null {
  for (const a of any) {
    if (a.includes(" ")) {
      if (` ${norm} `.includes(` ${a} `) || norm.includes(a)) return a;
    } else if (tokens.some((t) => t.startsWith(a))) return a;
  }
  return null;
}

const has = (norm: string, tokens: string[], cues: string[]) => matches(cues, norm, tokens) !== null;

const SITUATION = ["the situation", "the context", "at the time", "last year", "last semester", "last term", "during my", "when i was", "in my final year", "on a project", "our team", "we were", "i was working", "i was part of", "i was leading", "i was a member", "my team", "at my", "while i was", "one time", "one semester"];
const TASK = ["my task", "my role", "i was responsible", "i needed to", "the goal was", "i had to", "the challenge was", "i was asked to", "the aim was", "the objective", "our target", "the deadline", "my job was", "i was tasked", "i wanted to", "it was my job", "the problem was", "we needed"];
const ACTION = /\bi (?:\w+ed|built|wrote|led|made|set|ran|chose|decided|took|drew|spoke|taught|found|kept|began|started|split|sent|met|asked|told|did|put|gave|got|cut)\b/;
const RESULT = ["as a result", "the result", "result was", "in the end", "this led to", "which led to", "improved", "reduced", "increased", "saved", "delivered", "launched", "shipped", "learned", "learnt", "outcome", "ended up", "went from", "so we", "we won", "passed", "the project was", "afterwards", "since then", "it worked", "it didn't work", "it did not work"];
const REASONING = ["because", "so that", "therefore", "trade-off", "tradeoff", "trade off", "instead of", "rather than", "the reason", "which meant", "that way", "in order to", "since the", "this means", "which means", "depends on", "as opposed to", "otherwise"];
const EXAMPLE = ["for example", "for instance", "such as", "e.g", "like when", "one case", "in one", "an example", "say you", "suppose", "imagine"];

const NUMBER = /\b\d+(?:[.,]\d+)?\s?(?:%|percent|x\b|ms|seconds?|minutes?|hours?|days?|weeks?|months?|years?|users?|people|students?|members?|tickets?|requests?|documents?|records?|rows?|queries|cases?)?/g;

const NUMBER_WORD = /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|hundred|thousand|dozen|half)\s+[a-z]{3,}/g;
const STOPWORDS = new Set(["the", "and", "to", "of", "a", "in", "i", "we", "it", "that", "is", "for", "on", "with", "as", "was", "my", "so", "because", "then", "this", "be", "are", "at", "by", "an", "or", "from", "would", "will", "can", "not", "but", "if", "have", "has", "had", "you", "our", "me", "they", "their", "when", "what", "which", "there", "were", "do", "did", "how", "more", "than", "also", "into", "about"]);

function namedThings(answer: string): number {
  // Capitalised words that do not start a sentence, and tokens with digits, underscores or internal capitals: tools, products, people, places.
  const found = new Set<string>();
  const sentences = answer.split(/(?<=[.!?])\s+|\n+/);
  for (const s of sentences) {
    const ws = s.split(/\s+/).map((w) => w.replace(/^[^A-Za-z0-9_]+|[^A-Za-z0-9_.+#-]+$/g, "")).filter(Boolean);
    ws.forEach((w, i) => {
      if (/^(I|I'm|I've|I'll|I'd|A|An|The|We|My|Our)$/.test(w)) return;
      if ((i > 0 && /^[A-Z][A-Za-z0-9+#.-]{1,}$/.test(w)) || /[0-9_]/.test(w) && /[A-Za-z]/.test(w) || /^[a-z]+[A-Z][A-Za-z]*$/.test(w)) found.add(w.toLowerCase());
    });
  }
  return found.size;
}

/* ---------------- evaluation ---------------- */

function criterion(c: RubricCriterion, norm: string, tokens: string[]): CriterionResult {
  const matched: string[] = [];
  const missing: string[] = [];
  for (const m of c.markers) {
    const hit = matches(m.any, norm, tokens);
    if (hit) matched.push(m.label);
    else missing.push(m.label);
  }
  const coverage = c.markers.length ? matched.length / c.markers.length : 0;
  const level: CriterionLevel = coverage >= STRONG_AT ? "strong" : coverage >= ADEQUATE_AT ? "adequate" : "weak";
  return { id: c.id, label: c.label, weight: c.weight, coverage: Math.round(coverage * 1000) / 1000, level, descriptor: c.descriptors[level], matched, missing };
}

export function evaluateAnswer(q: InterviewQuestion, rawAnswer: string): InterviewEvaluation {
  const answer = typeof rawAnswer === "string" ? rawAnswer.slice(0, 8000) : "";
  const norm = normalise(answer);
  const tokens = wordsOf(norm);
  const words = tokens.length;
  const bounds = boundsOf(q);
  const flags: string[] = [];
  const advice: string[] = [];

  const criteria = q.rubric.map((c) => criterion(c, norm, tokens));
  const totalWeight = criteria.reduce((n, c) => n + c.weight, 0) || 1;
  const content = criteria.reduce((n, c) => n + c.weight * c.coverage, 0) / totalWeight;

  // Structure
  const first = (norm.match(/\b(?:i|i'm|i've|i'll|i'd|my|me)\b/g) ?? []).length;
  const collective = (norm.match(/\b(?:we|we're|we've|our|us)\b/g) ?? []).length;
  const weOnly = collective >= 3 && first < 2;
  const numbers = (answer.match(NUMBER) ?? []).filter((n) => /\d/.test(n)).length + (norm.match(NUMBER_WORD) ?? []).length;
  const named = namedThings(answer);
  // One bare number is too easy to add for show ("100"); specificity needs at least two concrete signals.
  const specificOk = numbers + Math.min(named, 3) >= 2;
  const reasoning = has(norm, tokens, REASONING);
  const example = has(norm, tokens, EXAMPLE);
  const star = q.format === "star" ? { situation: has(norm, tokens, SITUATION), task: has(norm, tokens, TASK), action: ACTION.test(norm), result: has(norm, tokens, RESULT) || (numbers > 1 && /\b(?:by|to|from)\b/.test(norm)) } : undefined;
  const ownershipOk = first >= (q.format === "star" ? 3 : 2) && !weOnly;

  let shape: number;
  if (q.format === "star" && star) {
    const four = (Number(star.situation) + Number(star.task) + Number(star.action) + Number(star.result)) / 4;
    shape = 0.55 * four + 0.25 * Number(ownershipOk) + 0.2 * Number(specificOk);
  } else if (q.format === "motivation") shape = 0.4 * Number(ownershipOk) + 0.3 * Number(specificOk) + 0.3 * Number(reasoning);
  else shape = 0.4 * Number(reasoning) + 0.3 * Number(specificOk) + 0.3 * Number(example);

  let score = CONTENT_SHARE * content + SHAPE_SHARE * shape;

  // Integrity caps
  const lengthOk = words >= bounds.min && words <= bounds.max;
  if (words < bounds.min) {
    flags.push(`Too short to judge: ${words} words, at least ${bounds.min} expected.`);
    score = Math.min(score, 0.35);
  } else if (words > bounds.max) {
    flags.push(`Longer than ${bounds.max} words. Interviewers lose the thread; lead with the point and trim.`);
    score = Math.max(0, score - 0.05);
  }
  if (words >= 60) {
    const ttr = new Set(tokens).size / words;
    if (ttr < 0.3) {
      flags.push("The answer repeats the same words a lot; repeated filler does not add coverage.");
      score = Math.min(score, 0.4);
    }
  }
  if (words >= 15) {
    // Prose is full of function words; a keyword list is not. Marker-word density is the second signal.
    const stop = tokens.filter((t) => STOPWORDS.has(t)).length / words;
    const stems = q.rubric.flatMap((c) => c.markers.flatMap((m) => m.any)).flatMap((a) => a.split(" ")).filter((a) => a.length >= 4);
    const markerish = tokens.filter((t) => stems.some((st) => t.startsWith(st))).length / words;
    if (stop < 0.12 || markerish > 0.5) {
      flags.push("The answer reads as a list of keywords rather than an explanation; coverage is capped.");
      score = Math.min(score, 0.3);
    }
  }
  score = Math.round(Math.min(1, Math.max(0, score)) * 1000) / 1000;

  // Advice, most useful first: whose actions, then structure, then missing content.
  if (weOnly) advice.push("You mostly said “we”. The interviewer is judging you, so say what you personally did.");
  for (const c of [...criteria].sort((a, b) => b.weight - a.weight)) {
    if (c.level !== "strong" && c.missing.length) advice.push(`${c.label}: ${c.level === "weak" ? "add" : "also cover"} ${c.missing.slice(0, 2).join("; ")}.`);
  }
  if (star) {
    if (!star.situation) advice.push("Set the scene in one or two sentences: where, when and who was involved.");
    if (!star.task) advice.push("Say what you were responsible for or trying to achieve.");
    if (!star.action) advice.push("Describe what you did, step by step, using “I”.");
    if (!star.result) advice.push("Finish with the result, with a number if you can, and what you learned.");
  }
  if (!specificOk) advice.push("Add something concrete: a number, a tool, a date, a name of a thing you used.");
  if (q.format !== "star" && !reasoning) advice.push("Explain why, not only what: use “because”, “instead of” or name the trade-off.");

  const band: AnswerBand = words < bounds.min ? "too-short" : score >= 0.75 ? "thorough" : score >= 0.5 ? "partial" : "thin";
  const structure: StructureResult = {
    format: q.format,
    words,
    lengthOk,
    ...(star ? { star } : {}),
    ownership: { firstPerson: first, collective, weOnly },
    specificity: { numbers, namedThings: named, ok: specificOk },
    reasoning,
    example,
    score: Math.round(shape * 1000) / 1000,
  };
  return { evalVersion: EVAL_VERSION, questionId: q.id, score, band, criteria, structure, flags, advice: advice.slice(0, 6), note: COVERAGE_NOTE };
}

/** Mean coverage of a session's answers, or null when there are none (unknown stays unknown). */
export function sessionCoverage(evals: Array<Pick<InterviewEvaluation, "score">>): number | null {
  if (!evals.length) return null;
  return Math.round((evals.reduce((n, e) => n + e.score, 0) / evals.length) * 1000) / 1000;
}
