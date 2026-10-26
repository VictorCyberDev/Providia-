import { getAssessment } from "@/lib/mastery/content";
import { fail, isObject, isSlug, json, learnerOnly, readJson } from "@/lib/mastery/http";
import { masteryDeps } from "@/lib/mastery/runtime";
import { attemptAssessment } from "@/lib/mastery/service";

export const dynamic = "force-dynamic";

/** Score an assessment attempt on the server. Evidence (assessment_passed, system authority) is written only by this scorer. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const { id } = await ctx.params;
  const def = isSlug(id) ? getAssessment(id) : undefined;
  if (!def) return json(404, { reason: "not-found" });
  const body = await readJson(request, 40_000);
  if (body instanceof Response) return body;
  if (!isObject(body) || !isObject(body.answers)) return json(400, { reason: "bad-request" });
  try {
    const r = await attemptAssessment(masteryDeps(), { userId: who.userId, def, answers: body.answers });
    return json(200, { score: r.score, passed: r.passed, threshold: r.threshold, items: r.items.map((i) => ({ id: i.id, correct: i.correct })), explanations: r.explanations, evidenceRecorded: r.evidenceRecorded });
  } catch (e) {
    return fail(e);
  }
}
