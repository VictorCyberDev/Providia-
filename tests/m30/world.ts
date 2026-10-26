import { ALLOWED_AUTHORITY } from "../../src/domain/career/evidence";
import type { EvidenceRecord } from "../../src/domain/career/types";
import type { Course } from "../../src/domain/learn/course";
import { permutation } from "../../src/domain/learn/completion";
import { fire } from "../../src/lib/bridge/hooks";
import { registerEvidenceHooks, unregisterEvidenceHooks } from "../../src/lib/bridge/register";
import type { CareerApiDeps } from "../../src/lib/career/api";
import { loadCareerContent } from "../../src/lib/career/catalog-server";
import type { CareerDeps } from "../../src/lib/career/deps";
import type { RecordEvidenceInput } from "../../src/lib/career/evidence-server";
import { memoryCareer } from "../../src/lib/career/memory-store";
import { relatedOpportunities } from "../../src/lib/career/opportunity-link";
import { recomputeCareerSafely, withCareerRecompute } from "../../src/lib/career/recompute";
import { makeLedgerRecorder } from "../../src/lib/learn/career-hook";
import { startAssessment, submitAssessment, submitCheckpoint, type LearnDeps } from "../../src/lib/learn/service";
import type { MasteryDeps } from "../../src/lib/mastery/service";
import { MemoryMasteryStore } from "../../src/lib/mastery/memory-store";
import { latestDecision } from "../../src/lib/mastery/store";
import type { AcceptedArtifactRow } from "../../src/lib/mastery/passport";
import type { JudgeProvider, JudgeRequest } from "../../src/lib/mastery/judge";
import { FakeLearnStore } from "../fixtures/courses/fake-store";
import { acceptedProject } from "../unit/bridge-fixture";

/**
 * Shared world for the M30 acceptance specs. Every collaborator is the REAL domain/service code of the earlier workstreams; only the
 * persistence ports (the in-memory stores those workstreams ship for their own tests), the clock, and the model are injected fakes.
 * There is ONE evidence ledger: Learn's recorder, Mastery's recorder and the Career diagnosis all read and write the same rows,
 * which mirror migration 0045 (authority must fit the kind; one row per learner, skill, kind and source).
 */
export const TODAY = "2026-10-26";
export const T0 = Date.parse(`${TODAY}T09:00:00.000Z`);

/** Test identity conventions of the repo: v4-shaped UUIDs with a recognisable tail (see career-app-api, bridge-integration). */
export const LEARNER = "30000000-0000-4000-8000-0000000000a1";
export const OTHER_LEARNER = "30000000-0000-4000-8000-0000000000b2";
export const REVIEWER = "30000000-0000-4000-8000-0000000000c3";
export const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const ROLE_ID = "ai-agent-engineer";

export interface LedgerRow extends RecordEvidenceInput { id: number; at: string }

export interface World {
  clock: { ms: number };
  tick(minutes?: number): string;
  career: ReturnType<typeof memoryCareer>;
  careerDeps: CareerDeps;
  api: CareerApiDeps;
  /** Every row written through the recorders, with the full input (course, version, score), in write order. */
  ledgerRows: LedgerRow[];
  rowsOf(userId: string): EvidenceRecord[];
  write(i: RecordEvidenceInput): Promise<boolean>;
  learnStore: FakeLearnStore;
  learn: LearnDeps;
  mastery: MemoryMasteryStore;
  judge: { current: JudgeProvider | null };
  masteryDeps: MasteryDeps;
  /** Calls made on the injected fake model by the mastery pipeline. */
  judgeCalls: JudgeRequest[];
  dispose(): void;
}

export function makeWorld(): World {
  const clock = { ms: T0 };
  const career = memoryCareer();
  const iso = () => new Date(clock.ms).toISOString();
  career.clock.now = iso();
  const tick = (minutes = 1) => {
    clock.ms += minutes * 60_000;
    career.clock.now = iso();
    return career.clock.now;
  };

  const ledgerRows: LedgerRow[] = [];
  const write = async (i: RecordEvidenceInput): Promise<boolean> => {
    // The same two rules the database enforces (record_learner_evidence, 0045).
    if (!ALLOWED_AUTHORITY[i.kind]?.includes(i.authority)) throw new Error(`authority ${i.authority} cannot vouch for ${i.kind}`);
    if (!/^[a-z]+\.[a-z0-9]+(?:-[a-z0-9]+)*$/.test(i.skill)) throw new Error("bad skill id");
    if (career.evidence.some((r) => r.userId === i.userId && r.skill === i.skill && r.kind === i.kind && r.sourceRef === i.sourceRef)) return false;
    // every accepted write moves the clock one minute, so every evidence row and every snapshot has its own timestamp
    const at = tick(1);
    career.addEvidence(i.userId, { skill: i.skill, kind: i.kind, authority: i.authority, sourceRef: i.sourceRef, at });
    ledgerRows.push({ ...i, id: ledgerRows.length + 1, at });
    return true;
  };

  const careerDeps: CareerDeps = {
    evidence: (u) => career.evidenceOf(u),
    admin: career.admin,
    content: loadCareerContent,
    opportunities: (role, today) => relatedOpportunities(role, { today }),
    today: () => TODAY,
  };
  // Authentication as the career API tests do it: the header plays the part of a verified session. No header is signed out.
  const api: CareerApiDeps = {
    career: careerDeps,
    async authenticate(request) {
      const u = request.headers.get("x-test-user");
      return u ? { userId: u, goals: career.forUser(u) } : "signed-out";
    },
  };

  const mastery = new MemoryMasteryStore();
  const judge: { current: JudgeProvider | null } = { current: null };
  const judgeCalls: JudgeRequest[] = [];
  const proxyJudge: JudgeProvider = {
    name: "fake-judge",
    async judge(req) {
      judgeCalls.push(req);
      if (!judge.current) throw new Error("model unavailable");
      return judge.current.judge(req);
    },
  };
  const masteryDeps: MasteryDeps = { store: mastery, record: write, judge: proxyJudge, onEvidenceChanged: (u, s) => fire("mastery", u, s) };

  const learnStore = new FakeLearnStore();
  let seedN = 0;
  // The REAL ledger recorder of Learn (authority "system" only), the REAL career feedback wrapper, and the learn_accepted_projects rule.
  const recorder = makeLedgerRecorder({ load: async (u) => career.evidenceOf(u), write, changed: (u, s) => fire("learn", u, s) });
  const learn: LearnDeps = {
    store: learnStore,
    evidence: withCareerRecompute(recorder, careerDeps),
    projectAccepted: async (u, s, v) => acceptedProject(mastery, u, s, v),
    newSeed: () => `m30seed-${(seedN++).toString(16).padStart(4, "0")}-0123456789abcdef`,
  };

  // One listener for every way evidence changes (Mastery and Learn), as docs/integration/bridge.md prescribes.
  unregisterEvidenceHooks();
  registerEvidenceHooks({ onEvidenceChanged: (u) => void recomputeCareerSafely(u, careerDeps) });

  return {
    clock, tick, career, careerDeps, api, ledgerRows, rowsOf: (u) => career.evidence.filter((e) => e.userId === u).map((e) => ({ id: e.id, skill: e.skill, kind: e.kind, authority: e.authority, at: e.at, sourceRef: e.sourceRef })),
    write, learnStore, learn, mastery, judge, masteryDeps, judgeCalls, dispose: () => unregisterEvidenceHooks(),
  };
}

/** Answers that pass a lesson checkpoint: the course's own keys (server side knowledge in a test, never shipped to a client). */
export const lessonsOf = (course: Course) => course.modules.flatMap((m) => m.lessons);

export async function passLesson(w: World, userId: string, course: Course, lessonId: string) {
  const l = lessonsOf(course).find((x) => x.id === lessonId)!;
  return submitCheckpoint(w.learn, { userId, course, lessonId, answers: l.checkpoint.map((q) => q.answer) });
}

/** The choice index as SHOWN to the learner (server-side shuffled by the attempt seed) for the correct answer of each item. */
export async function answersFor(w: World, userId: string, course: Course, attemptId: string, wrongSkills: ReadonlySet<string> | "all" | null = null): Promise<Record<string, number>> {
  const row = (await w.learn.store.attempt(userId, attemptId))!;
  return Object.fromEntries(
    row.itemIds.map((id) => {
      const item = course.assessment.items.find((i) => i.id === id)!;
      const right = permutation(row.seed, id, 4).indexOf(item.answer);
      const wrong = wrongSkills === "all" || (wrongSkills !== null && wrongSkills.has(item.skill));
      return [id, wrong ? (right + 1) % 4 : right];
    }),
  );
}

export async function takeAssessment(w: World, userId: string, course: Course, wrongSkills: ReadonlySet<string> | "all" | null = null) {
  const started = await startAssessment(w.learn, { userId, course });
  const answers = await answersFor(w, userId, course, started.attemptId, wrongSkills);
  const out = await submitAssessment(w.learn, { userId, course, attemptId: started.attemptId, answers });
  return { started, out };
}

/** The learn_accepted_projects / mastery_accepted_artifacts rule over the in-memory store: an accepted decision on a submission. */
export function acceptedArtifacts(store: MemoryMasteryStore, userId: string, titleOf: (kind: string, taskId: string) => string): AcceptedArtifactRow[] {
  return store.subs.flatMap((s) => {
    if (s.userId !== userId) return [];
    const evals = store.evals.filter((e) => e.submissionId === s.id);
    const d = latestDecision(evals);
    if (d?.outcome !== "accepted" || !d.authority) return [];
    return [{ submissionId: s.id, taskKind: s.taskKind, taskId: s.taskId, title: titleOf(s.taskKind, s.taskId), authority: d.authority as "rubric" | "reviewer", score: d.score, acceptedAt: d.createdAt, links: s.links, hasFile: s.filePath !== null }];
  });
}

/** Keys (not values) of an object graph. Used to assert that no probability-like field exists anywhere in an output. */
export function keysOf(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => keysOf(v, out));
  else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) { out.push(k); keysOf(v, out); }
  return out;
}
export const FORBIDDEN_KEY = /probab|chance|likelihood|odds|hire|hiring|selection_?score|admit/i;
