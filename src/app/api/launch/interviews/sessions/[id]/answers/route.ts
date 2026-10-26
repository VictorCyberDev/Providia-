import { crossSite, fail, isObject, json, learnerOnly, readJson } from "@/lib/launch/http";
import { submitAnswer } from "@/lib/launch/interview-service";
import { launchDeps } from "@/lib/launch/runtime";

export const dynamic = "force-dynamic";

/**
 * Submit one answer. The server evaluates it deterministically against the stored plan's question; nothing the client sends can set a
 * score, a level or evidence. `aiFeedback: true` additionally asks for optional, advisory AI feedback when a provider is configured.
 */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const body = await readJson(request, 24_000);
  if (body instanceof Response) return body;
  if (!isObject(body)) return json(400, { reason: "bad_input", message: "expected an object" });
  try {
    const result = await submitAnswer(launchDeps(), who.userId, (await ctx.params).id, { questionId: body.questionId, answer: body.answer, durationSeconds: body.durationSeconds, aiFeedback: body.aiFeedback });
    return json(200, { result });
  } catch (e) {
    return fail(e);
  }
}
