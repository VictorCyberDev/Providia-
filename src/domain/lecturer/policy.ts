import type { Depth, LecturerContext, LecturerMode, RequestedMode, TeachingPlan } from "./types";

/**
 * Adaptive teaching policy. Pure and deterministic: real state in, plan with reasons out.
 * Order of precedence (first match wins for "auto"):
 *   1. missing prerequisite (skill graph)      -> remediation first, foundation depth
 *   2. wrong answer on a checkpoint just tried -> explain that answer
 *   3. repeated weakness on a lesson skill     -> prerequisite review / another example, foundation depth
 *   4. strong performance                      -> go deeper, stretch depth
 *   5. no signal yet                           -> check understanding
 * An explicit mode from the learner is always honoured; depth, remediation and career framing still adapt.
 * Nothing here reads or writes evidence: it consumes the already-derived context.
 */
export function planTeaching(ctx: LecturerContext, requested: RequestedMode): TeachingPlan {
  const reasons: string[] = [];
  const remediation = ctx.prerequisiteGaps;
  const wrong = ctx.lesson.checkpoints.filter((c) => c.attempted && !c.attempted.correct);
  const weak = ctx.skills.filter((s) => ctx.weakSkills.includes(s.skill));
  const strong = ctx.skills.filter((s) => ctx.strongSkills.includes(s.skill));

  let depth: Depth = "standard";
  if (remediation.length) {
    depth = "foundation";
    reasons.push(`Missing foundation: ${remediation.map((s) => `${s.name} (${s.levelLabel.toLowerCase()})`).join(", ")}. These come first.`);
  }
  if (weak.length) {
    depth = "foundation";
    reasons.push(`Repeated difficulty on ${weak.map((s) => s.name).join(", ")}, so the explanation starts from the basics.`);
  }
  if (strong.length && !remediation.length && !weak.length) {
    depth = "stretch";
    reasons.push(`Strong results on ${strong.map((s) => s.name).join(", ")}, so the examples are harder.`);
  }

  let mode: LecturerMode;
  if (requested !== "auto") {
    mode = requested;
    reasons.unshift(`You asked for "${requested.replace(/-/g, " ")}".`);
  } else if (remediation.length) {
    mode = "recommend-revision";
  } else if (wrong.length) {
    mode = "explain-incorrect";
    reasons.push(`You answered checkpoint ${wrong[0].index + 1} differently from the lesson, so we start there.`);
  } else if (weak.length) {
    mode = "another-example";
  } else if (strong.length) {
    mode = "go-deeper";
  } else {
    mode = "check-understanding";
    reasons.push("There is no earlier attempt data for this lesson yet, so we begin by checking what you already know.");
  }

  let careerFraming = ctx.goal;
  if (ctx.goal) {
    if (ctx.goal.links.length) reasons.push(`Examples are framed for your goal role, ${ctx.goal.roleName}, where this lesson's skills are used.`);
    else {
      reasons.push(`This lesson has no direct link to ${ctx.goal.roleName} in the skill framework, so no career framing is invented.`);
      if (mode !== "connect-career") careerFraming = null;
    }
  }
  if (mode === "connect-career" && !ctx.goal) reasons.push("No goal role is set, so career connections stay general.");
  if (!reasons.length) reasons.push("Standard explanation: no gaps or strong signals were found in your recorded state.");
  return { mode, depth, remediation, careerFraming, reasons };
}
