import { crossSite, fail, isObject, json, learnerOnly, readJson } from "@/lib/launch/http";
import { startSession } from "@/lib/launch/interview-service";
import { launchDeps } from "@/lib/launch/runtime";

export const dynamic = "force-dynamic";

/**
 * Start an interview practice session for a career role or a non-role set. The plan is built on the server from the authored question
 * sets and the role's requirements; the client never chooses questions. Practice is advice only and never creates skill evidence.
 */
export async function POST(request: Request) {
  const blocked = crossSite(request);
  if (blocked) return blocked;
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  if (!isObject(body)) return json(400, { reason: "bad_input", message: "expected an object" });
  const roleId = typeof body.roleId === "string" ? body.roleId : undefined;
  const set = body.set === "behavioural" || body.set === "scholarship" ? body.set : undefined;
  const opportunitySlug = typeof body.opportunitySlug === "string" ? body.opportunitySlug : undefined;
  const count = typeof body.count === "number" ? body.count : undefined;
  try {
    return json(200, { session: await startSession(launchDeps(), who.userId, { roleId, set, opportunitySlug, count }) });
  } catch (e) {
    return fail(e);
  }
}
