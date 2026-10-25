import { sanitizeSimulationAnswers } from "@/domain/mastery/answers";
import { getSimulation } from "@/lib/mastery/content";
import { isObject, isSlug, json, learnerOnly, readJson } from "@/lib/mastery/http";
import { loadOpenRun, saveRun } from "@/lib/mastery/runs";

export const dynamic = "force-dynamic";

/** Resume an in-progress simulation (answers saved so far). */
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const { id } = await ctx.params;
  const sim = isSlug(id) ? getSimulation(id) : undefined;
  if (!sim) return json(404, { reason: "not-found" });
  const run = await loadOpenRun(who.userId, sim.id);
  // answers saved against an older version of the task are not carried forward
  return json(200, { answers: run && run.version === sim.version ? run.answers : {} });
}

/** Save progress. Answers are cut down to the authored fields; nothing is evaluated until the learner submits. */
export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  const { id } = await ctx.params;
  const sim = isSlug(id) ? getSimulation(id) : undefined;
  if (!sim) return json(404, { reason: "not-found" });
  const body = await readJson(request, 120_000);
  if (body instanceof Response) return body;
  if (!isObject(body)) return json(400, { reason: "bad-request" });
  const answers = sanitizeSimulationAnswers(sim, body.answers);
  if (JSON.stringify(answers).length > 55_000) return json(413, { reason: "too-large" });
  await saveRun(who.userId, sim.id, sim.version, answers);
  return json(200, { saved: true });
}
