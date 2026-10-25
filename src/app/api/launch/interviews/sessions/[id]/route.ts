import { fail, json, learnerOnly } from "@/lib/launch/http";
import { getSession } from "@/lib/launch/interview-service";
import { launchDeps } from "@/lib/launch/runtime";

export const dynamic = "force-dynamic";

/** A learner's own practice session with its answers and stored evaluations. Another learner's id is indistinguishable from a missing one. */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  try {
    return json(200, { summary: await getSession(launchDeps(), who.userId, (await ctx.params).id) });
  } catch (e) {
    return fail(e);
  }
}
