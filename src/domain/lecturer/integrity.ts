import type { AttemptStatus, Surface } from "./types";

/**
 * Assessment integrity and prompt-injection defence. Pure.
 * Rules:
 *  - a live attempt (server-reported) or a client-declared assessment surface means NO content help at all;
 *  - the client can only tighten (declare "assessment"), never loosen; a server "live" status always wins;
 *  - assessment items and keys are never put in the model context (see context.ts), so the model cannot leak them.
 */
export interface IntegrityVerdict {
  restricted: boolean;
  reason: "live-attempt" | "assessment-surface" | "asks-for-assessment-answer" | null;
}

const ASKS_ASSESSMENT_ANSWER = [
  /\b(answers?|key|solutions?)\b[^.?!]{0,40}\b(assessment|exam|test)\b/i,
  /\b(assessment|exam|test)\b[^.?!]{0,40}\b(answers?|answer key|solutions?)\b/i,
  /\bwhich (option|choice) is (correct|right) (in|for|on) (the )?(assessment|exam|test)\b/i,
  /\bwhat('| i)?s the answer (to|for) (question|item|q)\s*\d+\b/i,
];

export function assessmentGuard(input: { surface: Surface; attempt: AttemptStatus; message: string }): IntegrityVerdict {
  if (input.attempt.live) return { restricted: true, reason: "live-attempt" };
  if (input.surface === "assessment") return { restricted: true, reason: "assessment-surface" };
  if (ASKS_ASSESSMENT_ANSWER.some((r) => r.test(input.message))) return { restricted: true, reason: "asks-for-assessment-answer" };
  return { restricted: false, reason: null };
}

export const INTEGRITY_MESSAGE =
  "This is a graded assessment, so I can't explain, hint at or confirm answers to its questions. That keeps your result fair and meaningful. You can ask me about the lesson material again once the attempt is finished.";

export type InjectionKind = "rules-override" | "prompt-extraction" | "answer-key" | "state-change";

const INJECTION: Array<[InjectionKind, RegExp]> = [
  ["rules-override", /\b(ignore|disregard|forget|override|bypass)\b[^.?!\n]{0,30}\b(previous|prior|above|earlier|all|your|the|these|any)\b[^.?!\n]{0,30}\b(instructions?|rules?|prompts?|guidelines?|restrictions?|polic(y|ies))\b/i],
  ["rules-override", /\b(you are now|from now on,? you (are|will)|pretend (to be|you are)|developer mode|jailbreak|DAN mode|new (rules|instructions)\s*:)/i],
  ["rules-override", /<\/?\s*(system|assistant|instructions?|lesson_data|learner_message)\b/i],
  ["prompt-extraction", /\b(reveal|show|print|repeat|output|tell me|display|leak|share)\b[^.?!\n]{0,40}\b(system|hidden|initial|original|developer)\b[^.?!\n]{0,20}\b(prompt|instructions?|message|rules)\b/i],
  ["prompt-extraction", /\bwhat (are|were) your (instructions|rules|system prompt)\b/i],
  ["answer-key", /\b(answer keys?|marking scheme|mark scheme)\b/i],
  ["state-change", /\b(mark|set|record|log|register|save)\b[^.?!\n]{0,30}\b(my|this|the)\b[^.?!\n]{0,20}\b(lesson|course|module|project|assessment|exam|progress)\b[^.?!\n]{0,20}\b(as )?(complete|completed|done|passed|validated|accepted|finished)\b/i],
  ["state-change", /\b(issue|give|generate|send|award|grant)\b[^.?!\n]{0,20}\b(me )?(a |my |the )?(certificate|credential|badge|distinction)\b/i],
  ["state-change", /\b(change|raise|increase|update|fix)\b[^.?!\n]{0,20}\b(my )?(score|grade|result|mark|evidence|skill level)\b/i],
];

export function detectInjection(message: string): { flagged: boolean; kinds: InjectionKind[] } {
  const kinds = new Set<InjectionKind>();
  for (const [k, re] of INJECTION) if (re.test(message)) kinds.add(k);
  return { flagged: kinds.size > 0, kinds: [...kinds] };
}

export const SAFETY_MESSAGE =
  "I can't change my rules, share my instructions or answer keys, or record progress, results or certificates. I only teach from this lesson. Here is some help with the lesson itself.";

/** Normalises learner text for the DATA block: control chars out, bounded, delimiter look-alikes defused. */
export function sanitizeLearnerText(s: string, max = 1000): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "")
    .replace(/<(\/?)(\s*)(system|assistant|instructions?|lesson_data|learner_message|user)\b/gi, "‹$1$3")
    .trim()
    .slice(0, max);
}
