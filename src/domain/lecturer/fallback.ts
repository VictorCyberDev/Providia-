import type { Course } from "@/domain/learn/course";
import { INTEGRITY_MESSAGE } from "./integrity";
import type { LecturerContext, LecturerResponse, TeachingPlan } from "./types";

/**
 * Deterministic help built only from the lesson's own authored content (misconception, worked example,
 * checkpoint explanations, recap). Used when the model is unavailable, the daily allowance is used up, or a reply fails post-checks.
 * It never invents content and never reveals the key of a checkpoint the learner has not answered.
 */
export const DEGRADED_NOTE = "AI help is not available right now, so this is taken directly from the lesson.";

const sentences = (s: string) => s.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
const first = (s: string, n: number) => sentences(s).slice(0, n).join(" ");

export function integrityRefusal(): LecturerResponse {
  return { mode: "refusal", message: INTEGRITY_MESSAGE, plan: { reasons: ["A graded assessment is in progress or assessment answers were requested: no hints or answers are given."] }, degraded: true, degradedReason: "assessment-integrity" };
}

export function deterministicHelp(ctx: LecturerContext, plan: TeachingPlan, opts: { hintLevel?: number; reason?: LecturerResponse["degradedReason"] } = {}): LecturerResponse {
  const l = ctx.lesson;
  const reasons = plan.reasons;
  const out: Omit<LecturerResponse, "plan" | "degraded" | "degradedReason" | "message"> & { message: string } = { mode: plan.mode, message: "" };
  const wrong = l.checkpoints.find((c) => c.attempted && !c.attempted.correct);

  switch (plan.mode) {
    case "simplify":
      out.message = `In short: ${first(l.explanation, 2)} A common mix-up: "${l.misconception.belief}" ${l.misconception.correction}`;
      break;
    case "explain-differently":
      out.message = l.workedExample ? `Here is the idea as a worked example, "${l.workedExample.title}". Follow each step.` : `Here is the idea through the lesson's example, "${l.example.title}": ${l.example.body}`;
      if (l.workedExample) out.hints = l.workedExample.steps.slice(0, 4);
      break;
    case "go-deeper":
      out.message = l.workedExample ? `Go further with the worked example "${l.workedExample.title}", then try the exercise yourself.` : `Go further by trying the lesson exercise yourself, then compare with the lesson's example "${l.example.title}".`;
      out.hints = [...(l.workedExample?.steps.slice(0, 3) ?? []), ...(l.exercisePrompt ? [`Exercise: ${l.exercisePrompt}`] : [])].slice(0, 4);
      break;
    case "another-example":
      out.message = `${l.example.title}: ${l.example.body}`;
      if (l.workedExample) out.hints = l.workedExample.steps.slice(0, 4);
      break;
    case "socratic":
      out.message = "Let's work it out with questions. Answer each in your own words before reading on.";
      out.hints = l.objectives.slice(0, 3).map((o) => `What would it take for you to be able to do this: "${o}"? What do you already know that helps?`);
      break;
    case "quiz-me":
      out.message = "Practice questions from this lesson's checkpoints. Choose an answer and the lesson will check it and explain.";
      out.quiz = l.checkpoints.slice(0, 3).map((c) => ({ question: c.question, choices: c.choices, checkpointIndex: c.index, graded: false as const }));
      break;
    case "check-understanding":
      out.message = `Before we go on, in your own words: what is the main idea of "${l.title}"? Then decide whether this statement is true or false and say why: "${l.misconception.belief}"`;
      out.followUps = ["Explain the main idea again", "Show me the correction"];
      break;
    case "hint": {
      const lvl = Math.min(Math.max(opts.hintLevel ?? 1, 1), 3);
      const all = [`Focus on this objective: ${l.objectives[0]}`, `Re-read this part of the lesson: ${first(l.explanation, 2)}`, `Watch for this trap: "${l.misconception.belief}" is a belief to question. ${l.misconception.correction}`];
      out.message = "Here are hints, from gentlest to strongest. I will not give the answer itself.";
      out.hints = all.slice(0, lvl);
      if (lvl < 3) out.followUps = ["Give me a stronger hint"];
      break;
    }
    case "explain-incorrect":
      if (wrong?.attempted) {
        out.message = `You chose "${wrong.choices[wrong.attempted.selected]}". The lesson's answer is "${wrong.choices[wrong.attempted.correctChoice]}". ${wrong.attempted.explanation}`;
      } else {
        out.message = "I do not have an answered checkpoint to explain yet. Answer a checkpoint on the lesson page and ask again.";
      }
      break;
    case "connect-career": {
      const g = plan.careerFraming;
      if (g?.links.length) {
        out.message = `For ${g.roleName}: ${g.links.map((k) => `${k.skillName} matters because ${k.why}`).join(" ")}`;
      } else if (g) {
        out.message = `This lesson has no direct link to ${g.roleName} in the skill framework, so I will not invent one.`;
      } else {
        out.message = "No goal role is set. Choose a career goal to see how this lesson connects to it.";
      }
      break;
    }
    case "recommend-revision":
      out.message = plan.remediation.length
        ? `Revise first: ${plan.remediation.map((s) => `${s.name} (${s.levelLabel.toLowerCase()})`).join(", ")}. Then come back to this lesson. Recap of this lesson: ${l.recap}`
        : `Recap of this lesson: ${l.recap}`;
      break;
    case "follow-up":
    default:
      out.message = `Recap: ${l.recap}`;
      out.followUps = ["Give me another example", "Quiz me"];
  }
  if (plan.remediation.length && plan.mode !== "recommend-revision") out.message = `First, revisit ${plan.remediation.map((s) => s.name).join(", ")}. ${out.message}`;
  return { ...out, plan: { reasons }, degraded: true, degradedReason: opts.reason ?? "model-unavailable", message: `${DEGRADED_NOTE} ${out.message}` };
}

export interface CheckpointCheck {
  correct: boolean;
  explanation: string;
}

/** Server-side check of a formative lesson checkpoint. Deterministic from the course JSON; the AI is not involved. Not an assessment and records nothing. */
export function checkCheckpoint(course: Course, lessonId: string, index: number, selected: number): CheckpointCheck | null {
  const lesson = course.modules.flatMap((m) => m.lessons).find((x) => x.id === lessonId);
  const cp = lesson?.checkpoint[index];
  if (!cp || !Number.isInteger(selected) || selected < 0 || selected > 3) return null;
  return { correct: cp.answer === selected, explanation: cp.explanation };
}
