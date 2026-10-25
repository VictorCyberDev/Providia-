import { levelLabel, skillState } from "@/domain/career/evidence";
import { asString, json, readBody, sameOrigin, see } from "@/lib/learn/http";
import type { CareerDeps } from "./deps";
import { isSkillId, roleGroups } from "./framework";
import { declareSkillSchema, fieldsOf, GoalError, mergeFields, parseGoalWrite, type CareerGoal, type GoalWrite } from "./goals";
import { coursesForSkill, proofTasksForSkill } from "./offers";
import { goalView } from "./overview";
import { recomputeCareerSafely } from "./recompute";
import { loadCareerOverview, loadChanges } from "./service";
import type { GoalStore } from "./store";

/**
 * Route-handler logic for /api/career/*, with authentication injected so the auth boundary is unit-tested.
 *
 * Boundary rules (all tested):
 *  - the learner id is only ever taken from the authenticated session; no body field can name another user (bodies are validated strictly,
 *    so a `userId`, `isPrimary` or `archivedAt` key is a 400, not ignored);
 *  - goal writes run through the learner's OWN session (RLS), so another learner's goal id is "not found" (404), never a 403 that confirms it exists;
 *  - the service role is used only for the evidence read and the snapshot append, both scoped to the authenticated user id;
 *  - mutating requests must be same-origin; responses are never cached.
 * Each handler works as JSON or as a plain HTML form post (303 back to the page), so the pages need no client JavaScript.
 */
export interface Session {
  userId: string;
  goals: GoalStore;
}
export interface CareerApiDeps {
  career: CareerDeps;
  authenticate(request: Request): Promise<Session | "signed-out" | "unavailable">;
}

const LOGIN = "/login?next=%2Fapp%2Fcareer";

async function gate(request: Request, deps: CareerApiDeps, isForm = false): Promise<Session | Response> {
  const who = await deps.authenticate(request);
  if (who === "unavailable") return json({ error: "unavailable", message: "Career Intelligence needs accounts, which are not configured in this build." }, 503);
  if (who === "signed-out") return isForm ? see(request, LOGIN) : json({ error: "signed-out", message: "Sign in to use Career Intelligence." }, 401);
  return who;
}
const isResponse = (x: Session | Response): x is Response => x instanceof Response;

function serverError(): Response {
  return json({ error: "unavailable", message: "Something went wrong on our side. Your goals and evidence are safe; try again." }, 500);
}

export async function handleOverview(request: Request, deps: CareerApiDeps): Promise<Response> {
  const s = await gate(request, deps);
  if (isResponse(s)) return s;
  try {
    const full = await loadCareerOverview(s.userId, s.goals, deps.career, { persist: true });
    const overview = { ...full, live: undefined };
    const wantRoles = new URL(request.url).searchParams.get("roles") === "1";
    return json({ ...overview, ...(wantRoles ? { roles: roleGroups() } : {}) });
  } catch {
    return serverError();
  }
}

export async function handleChanges(request: Request, deps: CareerApiDeps): Promise<Response> {
  const s = await gate(request, deps);
  if (isResponse(s)) return s;
  try {
    return json(await loadChanges(s.userId, s.goals, deps.career));
  } catch {
    return serverError();
  }
}

export async function handleGoalsGet(request: Request, deps: CareerApiDeps): Promise<Response> {
  const s = await gate(request, deps);
  if (isResponse(s)) return s;
  try {
    const goals = await s.goals.list();
    return json({ goals: goals.map((g) => goalView(g)), primaryGoalId: goals.find((g) => g.isPrimary)?.id ?? null });
  } catch {
    return serverError();
  }
}

/** POST and PATCH /api/career/goals. POST defaults to action "save", PATCH to "update". */
export async function handleGoalsWrite(request: Request, deps: CareerApiDeps, method: "POST" | "PATCH"): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const body = await readBody(request);
  const s = await gate(request, deps, body.isForm);
  if (isResponse(s)) return s;
  const parsed = parseGoalWrite(body.data, method);
  if (!parsed.ok) return body.isForm ? see(request, "/app/career/goals?problem=invalid") : json({ error: "invalid", message: "That goal could not be saved.", problems: parsed.problems }, 400);

  try {
    const goals = await applyWrite(s.goals, parsed.value);
    await recomputeCareerSafely(s.userId, deps.career);
    if (body.isForm) return see(request, "/app/career");
    return json({ goals: goals.map((g) => goalView(g)), primaryGoalId: goals.find((g) => g.isPrimary)?.id ?? null });
  } catch (e) {
    if (e instanceof GoalError) return body.isForm ? see(request, "/app/career/goals?problem=not-found") : json({ error: "not-found", message: "That goal does not exist." }, 404);
    return serverError();
  }
}

async function applyWrite(store: GoalStore, w: GoalWrite): Promise<CareerGoal[]> {
  if (w.action === "save") {
    await store.save({ roleId: w.roleId, makePrimary: w.makePrimary, seniority: w.seniority, geography: w.geography, horizonMonths: w.horizonMonths, workStyle: w.workStyle, constraints: w.constraints });
  } else if (w.action === "update") {
    // The learner's own goals only (the store is RLS-bound): someone else's id is not in this list.
    const goal = (await store.list()).find((g) => g.id === w.goalId);
    if (!goal) throw new GoalError("not-found", "goal not found");
    await store.save({ roleId: goal.roleId, makePrimary: w.makePrimary === true, ...mergeFields(goal, fieldsOf(w)) });
  } else if (w.action === "make_primary") await store.setPrimary(w.goalId);
  else await store.archive(w.goalId);
  return store.list();
}

/** POST /api/career/declare-skill: the learner claims a skill. A claim reaches "Claimed" and no further; the response says what would verify it. */
export async function handleDeclareSkill(request: Request, deps: CareerApiDeps): Promise<Response> {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const body = await readBody(request);
  const s = await gate(request, deps, body.isForm);
  if (isResponse(s)) return s;
  const parsed = declareSkillSchema.safeParse({ skill: asString(body.data.skill) });
  if (!parsed.success || !isSkillId(parsed.data.skill) || Object.keys(body.data).some((k) => k !== "skill")) {
    return body.isForm ? see(request, "/app/career?problem=unknown-skill") : json({ error: "unknown-skill", message: "That skill is not in the career framework." }, 400);
  }
  const skill = parsed.data.skill;
  try {
    const recorded = await s.goals.declareSkill(skill);
    await recomputeCareerSafely(s.userId, deps.career);
    if (body.isForm) return see(request, "/app/career#evidence");
    const evidence = await deps.career.evidence(s.userId);
    const content = deps.career.content();
    const verifyWith = [...coursesForSkill(content.offers, skill).filter((c) => c.hasAssessment).map((c) => `Pass the ${c.title} assessment`), ...proofTasksForSkill(content.proof, skill).map((t) => `Complete ${t.title} (${t.kind})`)];
    return json({
      skill,
      recorded,
      status: "claimed",
      level: levelLabel(skillState(skill, evidence).level),
      note: "A claim is your own statement. It reaches Claimed and no further until an assessment, accepted work or a reviewer backs it.",
      verifyWith: verifyWith.length ? verifyWith : ["No assessment or proof task exists yet for this skill on Providia."],
    });
  } catch {
    return serverError();
  }
}
