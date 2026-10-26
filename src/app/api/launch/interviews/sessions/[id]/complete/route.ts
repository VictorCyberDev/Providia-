import { crossSite, fail, json, learnerOnly } from "@/lib/launch/http";
import { completeSession } from "@/lib/launch/interview-service";
import { launchDeps } from "@/lib/launch/runtime";

export const dynamic = "force-dynamic";

/** Finish a session (needs at least one answer) and return its coverage summary. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  try {
    return json(200, { summary: await completeSession(launchDeps(), who.userId, (await ctx.params).id) });
  } catch (e) {
    return fail(e);
  }
}
