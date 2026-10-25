import type { EvidenceRecord } from "@/domain/career/types";
import { applyArchive, applySave, applySetPrimary, EMPTY_FIELDS, type CareerGoal } from "./goals";
import { stateHash, type SnapshotData, type SnapshotRow } from "./snapshot";
import type { AdminCareerStore, GoalStore } from "./store";

/**
 * In-memory implementation of the career stores for unit tests. It mimics the database contract, including row level security: a GoalStore made
 * by `forUser(id)` can only ever see or change that learner's rows, exactly like the Supabase session client does. The goal rules are the same
 * pure functions that specify migration 0047.
 */
export interface MemoryCareer {
  goals: CareerGoal[];
  snapshotsAll: Array<SnapshotRow & { userId: string }>;
  evidence: Array<EvidenceRecord & { userId: string }>;
  forUser(userId: string): GoalStore;
  admin: AdminCareerStore;
  evidenceOf(userId: string): Promise<EvidenceRecord[]>;
  addEvidence(userId: string, e: Omit<EvidenceRecord, "id" | "at"> & { at?: string }): void;
  clock: { now: string };
}

export function memoryCareer(): MemoryCareer {
  let n = 0;
  const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const m: MemoryCareer = {
    goals: [],
    snapshotsAll: [],
    evidence: [],
    clock: { now: "2026-10-25T10:00:00.000Z" },
    forUser(userId) {
      return {
        async list() {
          return m.goals.filter((g) => g.userId === userId && g.archivedAt === null).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || b.updatedAt.localeCompare(a.updatedAt));
        },
        async save(i) {
          const r = applySave(m.goals, userId, i.roleId, { seniority: i.seniority, geography: i.geography, horizonMonths: i.horizonMonths, workStyle: i.workStyle, constraints: i.constraints }, i.makePrimary, id(), m.clock.now);
          m.goals = r.goals;
          return r.id;
        },
        async setPrimary(goalId) {
          m.goals = applySetPrimary(m.goals, userId, goalId, m.clock.now);
        },
        async archive(goalId) {
          m.goals = applyArchive(m.goals, userId, goalId, m.clock.now);
        },
        async declareSkill(skill) {
          if (m.evidence.some((e) => e.userId === userId && e.skill === skill && e.kind === "self_declared")) return false;
          m.addEvidence(userId, { skill, kind: "self_declared", authority: "learner", sourceRef: "self" });
          return true;
        },
        async snapshots(limit) {
          return m.snapshotsAll.filter((s) => s.userId === userId).sort((a, b) => b.computedAt.localeCompare(a.computedAt)).slice(0, limit);
        },
      };
    },
    admin: {
      async primaryGoal(userId) {
        return m.goals.find((g) => g.userId === userId && g.isPrimary && g.archivedAt === null) ?? null;
      },
      async snapshots(userId, limit) {
        return m.snapshotsAll.filter((s) => s.userId === userId).sort((a, b) => b.computedAt.localeCompare(a.computedAt)).slice(0, limit);
      },
      async appendSnapshot(userId, data: SnapshotData) {
        const goal = m.goals.find((g) => g.id === data.goalId);
        if (!goal || goal.userId !== userId) throw new Error("goal does not belong to this user");
        const h = stateHash(data);
        const last = m.snapshotsAll.filter((s) => s.userId === userId && s.goalId === data.goalId).sort((a, b) => b.computedAt.localeCompare(a.computedAt))[0];
        if (last?.stateHash === h) return false;
        m.snapshotsAll.push({ ...data, id: id(), userId, computedAt: m.clock.now, stateHash: h });
        return true;
      },
    },
    async evidenceOf(userId) {
      return m.evidence.filter((e) => e.userId === userId).map((e) => ({ id: e.id, skill: e.skill, kind: e.kind, authority: e.authority, at: e.at, sourceRef: e.sourceRef }));
    },
    addEvidence(userId, e) {
      m.evidence.push({ id: id(), at: m.clock.now, ...e, userId });
    },
  };
  return m;
}

export { EMPTY_FIELDS };
