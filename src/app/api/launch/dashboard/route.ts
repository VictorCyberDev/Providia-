import { fail, json, learnerOnly } from "@/lib/launch/http";
import { loadLaunchData } from "@/lib/launch/data";

export const dynamic = "force-dynamic";

/** The learner's own career-launch inputs: goal and diagnosis, evidence, learning progress, stated facts and interview state. Own rows only. */
export async function GET(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  try {
    return json(200, { data: await loadLaunchData(who.userId) });
  } catch (e) {
    return fail(e);
  }
}
