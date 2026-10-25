import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import type { ActionKind, Level, ReadinessLabel } from "@/domain/career/types";
import { GoalError, type CareerGoal, type GoalFields, type Seniority } from "./goals";
import { stateHash, type SnapshotData, type SnapshotRow } from "./snapshot";

/**
 * Storage seams for Career Intelligence.
 *
 *  GoalStore      acts for ONE signed-in learner. The production implementation is built from that learner's own Supabase session, so
 *                 row level security (own rows) and the SECURITY INVOKER goal functions of migration 0047 apply. It takes no user id:
 *                 there is nothing for a caller to get wrong, and a goal id that belongs to someone else is simply "not found".
 *  AdminCareerStore  service role, used by the feedback loop which runs after evidence changes with no browser session. EVERY method takes
 *                 the user id explicitly, and that id must come from an authenticated session or a server-side event, never from a request body.
 */
export interface SaveGoalInput extends GoalFields {
  roleId: string;
  makePrimary: boolean;
}

export interface GoalStore {
  /** The learner's active goals, primary first. */
  list(): Promise<CareerGoal[]>;
  save(input: SaveGoalInput): Promise<string>;
  setPrimary(goalId: string): Promise<void>;
  archive(goalId: string): Promise<void>;
  /** Records the learner's own claim (migration 0045 declare_skill). True when newly recorded, false when already claimed. */
  declareSkill(skill: string): Promise<boolean>;
  /** The learner's own snapshots, newest first (RLS: own rows). */
  snapshots(limit: number): Promise<SnapshotRow[]>;
}

export interface AdminCareerStore {
  primaryGoal(userId: string): Promise<CareerGoal | null>;
  snapshots(userId: string, limit: number): Promise<SnapshotRow[]>;
  /** Appends a snapshot unless the latest one for the goal has the same state. True when written. */
  appendSnapshot(userId: string, data: SnapshotData): Promise<boolean>;
}

// ---- row mapping -----------------------------------------------------------------------------------------------------

type GoalRow = { id: string; user_id: string; role_id: string; is_primary: boolean; seniority: string | null; geography: string | null; horizon_months: number | null; work_style: string | null; constraints: string | null; created_at: string; updated_at: string; archived_at: string | null };
const GOAL_COLS = "id, user_id, role_id, is_primary, seniority, geography, horizon_months, work_style, constraints, created_at, updated_at, archived_at";

const toGoal = (r: GoalRow): CareerGoal => ({
  id: r.id,
  userId: r.user_id,
  roleId: r.role_id,
  isPrimary: r.is_primary,
  seniority: (r.seniority as Seniority | null) ?? null,
  geography: r.geography,
  horizonMonths: r.horizon_months,
  workStyle: r.work_style,
  constraints: r.constraints,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  archivedAt: r.archived_at,
});

type SnapRow = { id: string; goal_id: string; role_id: string; label: string; coverage: number; met_count: number; gap_count: number; unknown_count: number; nba_kind: string; nba_skill: string | null; levels: Record<string, string> | null; framework_version: string; state_hash: string; computed_at: string };
const SNAP_COLS = "id, goal_id, role_id, label, coverage, met_count, gap_count, unknown_count, nba_kind, nba_skill, levels, framework_version, state_hash, computed_at";

const toSnap = (r: SnapRow): SnapshotRow => ({
  id: r.id,
  goalId: r.goal_id,
  roleId: r.role_id,
  label: r.label as ReadinessLabel,
  coverage: r.coverage,
  metCount: r.met_count,
  gapCount: r.gap_count,
  unknownCount: r.unknown_count,
  nbaKind: r.nba_kind as ActionKind,
  nbaSkill: r.nba_skill,
  levels: (r.levels ?? {}) as Record<string, Level>,
  frameworkVersion: r.framework_version,
  stateHash: r.state_hash,
  computedAt: r.computed_at,
});

const isNotFound = (e: { message?: string } | null) => Boolean(e?.message && /goal not found/i.test(e.message));

// ---- user-scoped (RLS) -----------------------------------------------------------------------------------------------

/** Built from the learner's own session client (cookie or bearer token). Never from the service role. */
export function userGoalStore(client: SupabaseClient): GoalStore {
  return {
    async list() {
      const { data, error } = await client.from("career_goals").select(GOAL_COLS).is("archived_at", null).order("is_primary", { ascending: false }).order("updated_at", { ascending: false }).limit(50);
      if (error) throw new Error(`goals read failed: ${error.message}`);
      return (data as GoalRow[]).map(toGoal);
    },
    async save(i) {
      const { data, error } = await client.rpc("save_career_goal", { p_role: i.roleId, p_seniority: i.seniority, p_geography: i.geography, p_horizon: i.horizonMonths, p_work_style: i.workStyle, p_constraints: i.constraints, p_make_primary: i.makePrimary });
      if (error) throw new Error(`goal save failed: ${error.message}`);
      return data as string;
    },
    async setPrimary(goalId) {
      const { error } = await client.rpc("set_primary_career_goal", { p_goal: goalId });
      if (isNotFound(error)) throw new GoalError("not-found", "goal not found");
      if (error) throw new Error(`goal update failed: ${error.message}`);
    },
    async archive(goalId) {
      const { error } = await client.rpc("archive_career_goal", { p_goal: goalId });
      if (isNotFound(error)) throw new GoalError("not-found", "goal not found");
      if (error) throw new Error(`goal archive failed: ${error.message}`);
    },
    async declareSkill(skill) {
      const { data, error } = await client.rpc("declare_skill", { p_skill: skill });
      if (error) throw new Error(`declare failed: ${error.message}`);
      return data !== null;
    },
    async snapshots(limit) {
      const { data, error } = await client.from("career_snapshots").select(SNAP_COLS).order("computed_at", { ascending: false }).limit(limit);
      if (error) throw new Error(`snapshots read failed: ${error.message}`);
      return (data as SnapRow[]).map(toSnap);
    },
  };
}

// ---- service role (feedback loop) ------------------------------------------------------------------------------------

export function supabaseAdminCareerStore(db: () => SupabaseClient = adminDb): AdminCareerStore {
  return {
    async primaryGoal(userId) {
      const { data, error } = await db().from("career_goals").select(GOAL_COLS).eq("user_id", userId).eq("is_primary", true).is("archived_at", null).maybeSingle();
      if (error) throw new Error(`goal read failed: ${error.message}`);
      return data ? toGoal(data as GoalRow) : null;
    },
    async snapshots(userId, limit) {
      const { data, error } = await db().from("career_snapshots").select(SNAP_COLS).eq("user_id", userId).order("computed_at", { ascending: false }).limit(limit);
      if (error) throw new Error(`snapshots read failed: ${error.message}`);
      return (data as SnapRow[]).map(toSnap);
    },
    async appendSnapshot(userId, s) {
      const { data, error } = await db().rpc("record_career_snapshot", {
        p_user: userId,
        p_goal: s.goalId,
        p_role: s.roleId,
        p_label: s.label,
        p_coverage: s.coverage,
        p_met: s.metCount,
        p_gap: s.gapCount,
        p_unknown: s.unknownCount,
        p_nba_kind: s.nbaKind,
        p_nba_skill: s.nbaSkill,
        p_levels: s.levels,
        p_framework_version: s.frameworkVersion,
        p_hash: stateHash(s),
      });
      if (error) throw new Error(`snapshot write failed: ${error.message}`);
      return data !== null;
    },
  };
}
