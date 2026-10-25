import { fail, json, learnerOnly } from "@/lib/launch/http";
import { progressFor } from "@/lib/launch/interview-service";
import { launchDeps } from "@/lib/launch/runtime";

export const dynamic = "force-dynamic";

/** Per-competency coverage trend over the learner's own practice. Coverage of expected points, not skill evidence. */
export async function GET(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  try {
    return json(200, { progress: await progressFor(launchDeps(), who.userId) });
  } catch (e) {
    return fail(e);
  }
}
