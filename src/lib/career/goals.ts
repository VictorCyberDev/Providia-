import { z } from "zod";
import { isRoleId } from "./framework";

/**
 * Career goal rules (pure). A learner may hold several active goals and has exactly one primary active goal.
 *
 * The functions `applySave`, `applySetPrimary` and `applyArchive` are the executable specification of the SQL functions in migration 0047
 * (save_career_goal, set_primary_career_goal, archive_career_goal). The in-memory store used by tests runs them, and the unit tests check the
 * invariants over many sequences. In production the database functions run as the signed-in user, so RLS (own rows) applies too.
 */
export const SENIORITY = ["entry", "junior", "mid", "senior"] as const;
export type Seniority = (typeof SENIORITY)[number];

export interface GoalFields {
  seniority: Seniority | null;
  geography: string | null;
  horizonMonths: number | null;
  workStyle: string | null;
  constraints: string | null;
}

export interface CareerGoal extends GoalFields {
  id: string;
  userId: string;
  roleId: string;
  isPrimary: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export const EMPTY_FIELDS: GoalFields = { seniority: null, geography: null, horizonMonths: null, workStyle: null, constraints: null };

export class GoalError extends Error {
  constructor(public code: "not-found" | "invalid", message: string) {
    super(message);
  }
}

// ---- input validation ------------------------------------------------------------------------------------------------

const blank = (v: unknown) => (typeof v === "string" ? (v.trim() === "" ? null : v.trim()) : v);
const text = (max: number) => z.preprocess(blank, z.string().max(max).nullable());
const seniority = z.preprocess(blank, z.enum(SENIORITY).nullable());
const horizon = z.preprocess((v) => (v === "" || v === undefined ? null : typeof v === "string" ? Number(v) : v), z.number().int().min(1).max(120).nullable());
const flag = z.preprocess((v) => v === true || v === "true" || v === "on" || v === "1", z.boolean());
const roleId = z.string().refine((v) => isRoleId(v), "unknown role");
const goalId = z.uuid();

const full = { seniority: seniority.default(null), geography: text(80).default(null), horizonMonths: horizon.default(null), workStyle: text(200).default(null), constraints: text(500).default(null) };
// For partial updates a missing key means "leave as is", while an explicit blank means "clear it".
const part = { seniority: seniority.optional(), geography: text(80).optional(), horizonMonths: z.preprocess((v) => (v === "" ? null : typeof v === "string" ? Number(v) : v), z.number().int().min(1).max(120).nullable()).optional(), workStyle: text(200).optional(), constraints: text(500).optional() };

/** Strict: unknown keys (a client-supplied userId, isPrimary, archivedAt ...) are rejected, never ignored. */
export const goalWriteSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save"), roleId, ...full, makePrimary: flag.default(false) }),
  z.strictObject({ action: z.literal("update"), goalId, ...part, makePrimary: flag.optional() }),
  z.strictObject({ action: z.literal("make_primary"), goalId }),
  z.strictObject({ action: z.literal("archive"), goalId }),
]);
export type GoalWrite = z.infer<typeof goalWriteSchema>;

export type ParsedGoalWrite = { ok: true; value: GoalWrite } | { ok: false; problems: string[] };

/** POST defaults to "save" (choose or edit a role as a goal); PATCH defaults to "update" (change one goal by id). */
export function parseGoalWrite(raw: unknown, method: "POST" | "PATCH"): ParsedGoalWrite {
  const obj = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!obj) return { ok: false, problems: ["body must be an object"] };
  const r = goalWriteSchema.safeParse({ action: method === "PATCH" ? "update" : "save", ...obj });
  if (r.success) return { ok: true, value: r.data };
  return { ok: false, problems: r.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).slice(0, 8) };
}

export const declareSkillSchema = z.strictObject({ skill: z.string().regex(/^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/) });

// ---- primary-goal rules ----------------------------------------------------------------------------------------------

type Primaryish = Pick<CareerGoal, "id" | "userId" | "isPrimary" | "archivedAt">;
const active = <T extends Pick<CareerGoal, "archivedAt">>(g: T) => g.archivedAt === null;

/** Violations of the goal invariants for one learner's goals. An empty list means: at most one primary, never an archived primary, and a learner with active goals has a primary. */
export function primaryProblems(goals: Primaryish[]): string[] {
  const out: string[] = [];
  const byUser = new Map<string, Primaryish[]>();
  for (const g of goals) byUser.set(g.userId, [...(byUser.get(g.userId) ?? []), g]);
  for (const [user, list] of byUser) {
    const prim = list.filter((g) => g.isPrimary && active(g));
    if (prim.length > 1) out.push(`${user}: ${prim.length} primary active goals`);
    if (list.some((g) => g.isPrimary && !active(g))) out.push(`${user}: an archived goal is primary`);
    if (list.some(active) && prim.length === 0) out.push(`${user}: active goals but no primary`);
  }
  return out;
}

export const primaryOf = (goals: CareerGoal[]): CareerGoal | null => goals.find((g) => g.isPrimary && active(g)) ?? null;

const touch = (g: CareerGoal, patch: Partial<CareerGoal>, now: string): CareerGoal => ({ ...g, ...patch, updatedAt: now });
const mine = (goals: CareerGoal[], userId: string, id: string) => goals.find((g) => g.id === id && g.userId === userId && active(g));

/** Save a goal for a role: updates the learner's existing active goal for that role, otherwise creates one. The first active goal becomes primary. */
export function applySave(goals: CareerGoal[], userId: string, role: string, fields: GoalFields, makePrimary: boolean, newId: string, now: string): { goals: CareerGoal[]; id: string } {
  const existing = goals.find((g) => g.userId === userId && g.roleId === role && active(g));
  let next: CareerGoal[];
  let id: string;
  if (existing) {
    id = existing.id;
    next = goals.map((g) => (g.id === id ? touch(g, fields, now) : g));
  } else {
    id = newId;
    next = [...goals, { id, userId, roleId: role, isPrimary: false, ...fields, createdAt: now, updatedAt: now, archivedAt: null }];
  }
  const otherPrimary = next.some((g) => g.userId === userId && g.id !== id && g.isPrimary && active(g));
  if (makePrimary || !otherPrimary) next = next.map((g) => (g.userId === userId && active(g) ? (g.id === id ? touch(g, { isPrimary: true }, now) : g.isPrimary ? touch(g, { isPrimary: false }, now) : g) : g));
  return { goals: next, id };
}

export function applySetPrimary(goals: CareerGoal[], userId: string, id: string, now: string): CareerGoal[] {
  if (!mine(goals, userId, id)) throw new GoalError("not-found", "goal not found");
  return goals.map((g) => (g.userId === userId && active(g) ? (g.id === id ? touch(g, { isPrimary: true }, now) : g.isPrimary ? touch(g, { isPrimary: false }, now) : g) : g));
}

/** Archives a goal. If it was the primary, the most recently updated remaining active goal becomes primary. */
export function applyArchive(goals: CareerGoal[], userId: string, id: string, now: string): CareerGoal[] {
  const target = mine(goals, userId, id);
  if (!target) throw new GoalError("not-found", "goal not found");
  let next = goals.map((g) => (g.id === id ? touch(g, { isPrimary: false, archivedAt: now }, now) : g));
  if (target.isPrimary) {
    const heir = next.filter((g) => g.userId === userId && active(g)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt))[0];
    if (heir) next = next.map((g) => (g.id === heir.id ? touch(g, { isPrimary: true }, now) : g));
  }
  return next;
}

/** Merge a partial update onto an existing goal's fields. Missing keys are left as they are; null clears. */
export function mergeFields(goal: GoalFields, patch: Partial<GoalFields>): GoalFields {
  return {
    seniority: patch.seniority !== undefined ? patch.seniority : goal.seniority,
    geography: patch.geography !== undefined ? patch.geography : goal.geography,
    horizonMonths: patch.horizonMonths !== undefined ? patch.horizonMonths : goal.horizonMonths,
    workStyle: patch.workStyle !== undefined ? patch.workStyle : goal.workStyle,
    constraints: patch.constraints !== undefined ? patch.constraints : goal.constraints,
  };
}

export function fieldsOf(w: { seniority?: Seniority | null; geography?: string | null; horizonMonths?: number | null; workStyle?: string | null; constraints?: string | null }): Partial<GoalFields> {
  const out: Partial<GoalFields> = {};
  if (w.seniority !== undefined) out.seniority = w.seniority;
  if (w.geography !== undefined) out.geography = w.geography;
  if (w.horizonMonths !== undefined) out.horizonMonths = w.horizonMonths;
  if (w.workStyle !== undefined) out.workStyle = w.workStyle;
  if (w.constraints !== undefined) out.constraints = w.constraints;
  return out;
}
