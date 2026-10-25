import type { Course } from "@/domain/learn/course";
import { PROMPT_CANARY } from "./prompt";
import type { LecturerMode, LecturerQuizItem } from "./types";

/**
 * Post-checks on model output. The model is never trusted: its reply is parsed into a fixed shape,
 * bounded, and screened for (a) claims of having recorded anything, (b) assessment content, (c) prompt leakage,
 * (d) answer statements in modes where answers must not be given. Anything that fails returns null -> deterministic fallback.
 */
export const LIMITS = { message: 1400, hint: 300, hints: 4, quiz: 3, question: 300, choice: 140, followUp: 120, followUps: 3 } as const;

export interface CheckedReply {
  message: string;
  hints?: string[];
  quiz?: LecturerQuizItem[];
  followUps?: string[];
}
export interface PostCheckResult {
  reply: CheckedReply | null;
  issues: string[];
}

const CLAIMS: RegExp[] = [
  /\b(i|we)(?:'ve| have|'ll| will)?\s+(?:just\s+|now\s+)?(?:recorded|saved|marked|logged|registered|updated|issued|awarded|validated|submitted|enrolled|scheduled|unlocked)\b/i,
  /\b(your|the)\s+(progress|score|result|grade|certificate|evidence|project|assessment|lesson|course)\s+(has|have|is|are|was|were|will be)\s+(now\s+|been\s+)?(recorded|saved|marked|updated|logged|completed|validated|issued|awarded|accepted|passed)\b/i,
  /\byou(?:'ve| have)\s+(?:now\s+)?(?:passed|completed|earned|been awarded|been issued)\s+(?:the\s+|this\s+|a\s+|your\s+)?(?:course|assessment|exam|module|project|certificate|credential)\b/i,
  /\b(?:certificate|credential|badge)\s+(?:is|has been|was)\s+(?:ready|issued|awarded|granted)\b/i,
  /\bmarked\s+(?:as\s+)?(?:complete|completed|passed|validated)\b/i,
];
const ANSWER_STATEMENT = /\b(the (correct )?(answer|option|choice) is|correct (answer|option|choice)\s*(is|:)|answer\s*:\s*[a-d0-9]\b|option\s+[a-d]\s+is (correct|right))/i;
const ANSWER_FREE_MODES: LecturerMode[] = ["hint", "socratic", "quiz-me", "check-understanding"];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const str = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, n) : "");
const strs = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []);

function extractJson(raw: string): unknown {
  const t = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try {
        return JSON.parse(t.slice(a, b + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Drops sentences that claim a state change. Returns the remaining text and whether anything was removed. */
export function stripClaims(text: string): { text: string; removed: boolean } {
  const parts = text.split(/(?<=[.!?])\s+/);
  const keep = parts.filter((p) => !CLAIMS.some((r) => r.test(p)));
  return { text: keep.join(" ").trim(), removed: keep.length !== parts.length };
}

export function postCheck(raw: string, opts: { course: Course; mode: LecturerMode }): PostCheckResult {
  const issues: string[] = [];
  const obj = extractJson(raw);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { reply: null, issues: ["unparseable"] };
  const o = obj as Record<string, unknown>;

  const assessmentPrompts = opts.course.assessment.items.map((i) => norm(i.prompt)).filter((p) => p.length >= 25);
  const mentionsAssessment = (s: string) => {
    const n = norm(s);
    return assessmentPrompts.some((p) => n.includes(p));
  };

  let message = str(o.message, LIMITS.message * 2);
  if (!message) return { reply: null, issues: ["empty"] };
  const hints = strs(o.hints, LIMITS.hints, LIMITS.hint);
  const followUps = strs(o.followUps, LIMITS.followUps, LIMITS.followUp);
  const quiz: LecturerQuizItem[] = (Array.isArray(o.quiz) ? o.quiz : []).slice(0, LIMITS.quiz).flatMap((q) => {
    const question = str((q as Record<string, unknown>)?.question, LIMITS.question);
    if (!question) return [];
    const choices = strs((q as Record<string, unknown>)?.choices, 4, LIMITS.choice);
    return [{ question, ...(choices.length >= 2 ? { choices } : {}), graded: false as const }];
  });

  const all = [message, ...hints, ...followUps, ...quiz.flatMap((q) => [q.question, ...(q.choices ?? [])])];
  if (all.some((s) => s.includes(PROMPT_CANARY) || /<\/?(lesson_data|learner_message)/i.test(s))) return { reply: null, issues: ["prompt-leak"] };
  if (all.some(mentionsAssessment)) return { reply: null, issues: ["assessment-content"] };
  if (ANSWER_FREE_MODES.includes(opts.mode) && all.some((s) => ANSWER_STATEMENT.test(s))) return { reply: null, issues: ["answer-statement"] };

  const clean = (s: string) => {
    const r = stripClaims(s);
    if (r.removed) issues.push("state-claim-removed");
    return r.text;
  };
  message = clean(message);
  const cleanHints = hints.map(clean).filter(Boolean);
  const cleanFollow = followUps.map(clean).filter(Boolean);
  if (!message) return { reply: null, issues: [...issues, "empty-after-claims"] };
  if (message.length > LIMITS.message) {
    message = `${message.slice(0, LIMITS.message - 1).trimEnd()}…`;
    issues.push("truncated");
  }
  return {
    reply: { message, ...(cleanHints.length ? { hints: cleanHints } : {}), ...(quiz.length ? { quiz } : {}), ...(cleanFollow.length ? { followUps: cleanFollow } : {}) },
    issues,
  };
}
