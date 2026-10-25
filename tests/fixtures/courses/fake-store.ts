import { randomBytes } from "node:crypto";
import { skillState } from "../../../src/domain/career/evidence";
import type { EvidenceRecord, Level } from "../../../src/domain/career/types";
import type { EvidenceIntent } from "../../../src/domain/learn/completion";
import { LESSON_PASS_THRESHOLD } from "../../../src/domain/learn/progress";
import { diffLevels, levelsFor } from "../../../src/lib/learn/career-hook";
import {
  LearnError,
  type AttemptRow,
  type CertificateRow,
  type CheckpointRecorded,
  type CompletionVerification,
  type CourseVersionSnapshot,
  type EnrollmentRow,
  type EvidenceChange,
  type EvidenceRecorder,
  type LearnStore,
  type LookupRow,
  type StoredLessonRow,
} from "../../../src/lib/learn/types";

/**
 * In-memory stand-ins for the database and the evidence ledger, mirroring the rules of migrations 0050-0053 closely enough to test
 * the service logic: server-scored progress only, immutable graded attempts, completion recomputed from stored rows, idempotent
 * certificate issuance bound to the course version. The real SQL is proven separately by tests/sql/learn-core.sql.
 */
export class FakeLearnStore implements LearnStore {
  versions = new Map<string, CourseVersionSnapshot>();
  enrolls: Array<EnrollmentRow & { userId: string }> = [];
  lessons = new Map<string, StoredLessonRow & { userId: string; slug: string; version: string }>();
  attemptRows: Array<AttemptRow & { userId: string; answerRows: Array<{ item_id: string; skill: string; choice: number | null; correct: boolean }> }> = [];
  certs: Array<CertificateRow & { userId: string }> = [];
  completions = new Set<string>();
  checkpointCalls = 0;
  checkpointLimit = Infinity;
  touches: string[] = [];

  private v = (slug: string, version: string) => this.versions.get(`${slug}@${version}`);

  async registerVersion(s: CourseVersionSnapshot) {
    const k = `${s.slug}@${s.version}`;
    const have = this.versions.get(k);
    if (!have) { this.versions.set(k, s); return true; }
    return have.contentHash === s.contentHash;
  }
  async enroll(userId: string, slug: string, version: string) {
    if (!this.v(slug, version)) throw new Error("unknown version");
    if (!this.enrolls.some((e) => e.userId === userId && e.slug === slug && e.version === version)) this.enrolls.push({ userId, slug, version, enrolledAt: new Date().toISOString(), lastLessonId: null, lastSeenAt: null });
  }
  async recordCheckpoint(i: { userId: string; slug: string; version: string; lessonId: string; correct: number; total: number; answers: Array<{ chosen: number | null; correct: boolean }> }): Promise<CheckpointRecorded> {
    const v = this.v(i.slug, i.version);
    if (!v || !v.lessonIds.includes(i.lessonId)) throw new Error("bad lesson");
    if (++this.checkpointCalls > this.checkpointLimit) throw new LearnError("rate-limited", "slow down");
    await this.enroll(i.userId, i.slug, i.version);
    const score = Math.round((i.correct / i.total) * 10000) / 10000;
    const now = score >= LESSON_PASS_THRESHOLD;
    const key = `${i.userId}|${i.slug}|${i.version}|${i.lessonId}`;
    const prev = this.lessons.get(key);
    const row = { userId: i.userId, slug: i.slug, version: i.version, lessonId: i.lessonId, attempts: (prev?.attempts ?? 0) + 1, bestScore: Math.max(prev?.bestScore ?? 0, score), passed: (prev?.passed ?? false) || now, lastAnswers: i.answers };
    this.lessons.set(key, row);
    const e = this.enrolls.find((x) => x.userId === i.userId && x.slug === i.slug && x.version === i.version)!;
    e.lastLessonId = i.lessonId;
    const lessonsPassed = [...this.lessons.values()].filter((r) => r.userId === i.userId && r.slug === i.slug && r.version === i.version && r.passed && v.lessonIds.includes(r.lessonId)).length;
    return { passed: row.passed, thisAttemptPassed: now, bestScore: row.bestScore, attempts: row.attempts, lessonsPassed, lessonsTotal: v.lessonIds.length };
  }
  async lessonRows(userId: string, slug: string, version: string) {
    return [...this.lessons.values()].filter((r) => r.userId === userId && r.slug === slug && r.version === version);
  }
  async enrollment(userId: string, slug: string, version: string) {
    return this.enrolls.find((e) => e.userId === userId && e.slug === slug && e.version === version) ?? null;
  }
  async enrollments(userId: string) {
    return this.enrolls.filter((e) => e.userId === userId);
  }
  async touch(userId: string, slug: string, version: string, lessonId: string) {
    this.touches.push(`${userId}|${slug}|${version}|${lessonId}`);
    return true;
  }
  async startAttempt(i: { userId: string; slug: string; version: string; seed: string; itemIds: string[]; maxPerDay: number }) {
    const mine = this.attemptRows.filter((a) => a.userId === i.userId && a.slug === i.slug && a.version === i.version);
    const open = mine.find((a) => a.status === "open");
    if (open) return { attemptId: open.id, seed: open.seed, itemIds: open.itemIds, startedAt: open.startedAt, reused: true };
    if (mine.length >= i.maxPerDay) throw new LearnError("rate-limited", "attempt limit");
    await this.enroll(i.userId, i.slug, i.version);
    const id = `00000000-0000-4000-8000-${randomBytes(6).toString("hex")}`;
    const row = { id, userId: i.userId, slug: i.slug, version: i.version, seed: i.seed, itemIds: i.itemIds, status: "open" as const, startedAt: new Date().toISOString(), submittedAt: null, correct: null, total: null, score: null, passed: null, skillScores: [], answers: {}, answerRows: [] };
    this.attemptRows.push(row);
    return { attemptId: id, seed: i.seed, itemIds: i.itemIds, startedAt: row.startedAt, reused: false };
  }
  private strip(a: (typeof this.attemptRows)[number]): AttemptRow {
    const { userId: _u, answerRows: _r, ...rest } = a;
    void _u; void _r;
    return { ...rest, answers: Object.fromEntries(a.answerRows.map((r) => [r.item_id, r.choice])) };
  }
  async attempt(userId: string, attemptId: string) {
    const a = this.attemptRows.find((x) => x.id === attemptId && x.userId === userId);
    return a ? this.strip(a) : null;
  }
  async attempts(userId: string, slug: string, version: string) {
    return this.attemptRows.filter((a) => a.userId === userId && a.slug === slug && a.version === version).map((a) => this.strip(a));
  }
  async gradeAttempt(i: { userId: string; attemptId: string; rows: Array<{ item_id: string; skill: string; choice: number | null; correct: boolean }>; skillScores: AttemptRow["skillScores"] }) {
    const a = this.attemptRows.find((x) => x.id === i.attemptId && x.userId === i.userId);
    if (!a) throw new LearnError("attempt-not-found", "no");
    if (a.status !== "open") throw new LearnError("attempt-not-open", "graded");
    const v = this.v(a.slug, a.version)!;
    a.answerRows = i.rows;
    const correct = i.rows.filter((r) => r.correct).length;
    const total = i.rows.length;
    a.status = "graded"; a.submittedAt = new Date().toISOString(); a.correct = correct; a.total = total; a.score = correct / total; a.passed = correct / total >= v.passMark - 1e-9; a.skillScores = i.skillScores;
    return { correct, total, score: a.score, passed: a.passed };
  }
  private verify(userId: string, slug: string, version: string, projectAccepted: boolean): CompletionVerification {
    const v = this.v(slug, version);
    if (!v) return { complete: false, lessonsOk: false, assessmentOk: false, projectOk: false, bestAttemptId: null, bestScore: null };
    const lessonsOk = v.lessonIds.every((id) => this.lessons.get(`${userId}|${slug}|${version}|${id}`)?.passed === true);
    const graded = this.attemptRows.filter((a) => a.userId === userId && a.slug === slug && a.version === version && a.status === "graded" && a.answerRows.length === v.itemCount);
    const best = graded.map((a) => ({ a, s: a.answerRows.filter((r) => r.correct).length / a.answerRows.length })).sort((x, y) => y.s - x.s)[0];
    const assessmentOk = !!best && best.s >= v.passMark - 1e-9;
    const projectOk = !v.projectRequired || projectAccepted;
    return { complete: lessonsOk && assessmentOk && projectOk, lessonsOk, assessmentOk, projectOk, bestAttemptId: best?.a.id ?? null, bestScore: best?.s ?? null };
  }
  async verifyCompletion(userId: string, slug: string, version: string, projectAccepted: boolean) {
    return this.verify(userId, slug, version, projectAccepted);
  }
  async completeCourse(userId: string, slug: string, version: string, projectAccepted: boolean) {
    const r = this.verify(userId, slug, version, projectAccepted);
    if (r.complete) this.completions.add(`${userId}|${slug}|${version}`);
    return r;
  }
  async issueCertificate(i: { userId: string; slug: string; version: string; name: string; namePublic: boolean; skills: Array<{ skill: string; basis: "assessed" | "covered" }>; projectAccepted: boolean }) {
    const existing = this.certs.find((c) => c.userId === i.userId && c.slug === i.slug && c.version === i.version);
    if (existing) return { certificateId: existing.certificateId, created: false, status: existing.status };
    if (!this.verify(i.userId, i.slug, i.version, i.projectAccepted).complete) throw new LearnError("not-complete", "no");
    const id = `PVD-${randomBytes(6).toString("hex").toUpperCase().replace(/[01ILOU]/g, "2").slice(0, 12).match(/.{4}/g)!.join("-")}`;
    this.certs.push({ userId: i.userId, certificateId: id, slug: i.slug, version: i.version, learnerName: i.name, namePublic: i.namePublic, courseTitle: this.v(i.slug, i.version)!.title, skills: i.skills, completedAt: new Date().toISOString(), issuedAt: new Date().toISOString(), status: "valid", revokedAt: null });
    return { certificateId: id, created: true, status: "valid" };
  }
  async certificate(userId: string, slug: string, version: string) {
    const c = this.certs.find((x) => x.userId === userId && x.slug === slug && x.version === version);
    if (!c) return null;
    const { userId: _u, ...rest } = c;
    void _u;
    return rest;
  }
  async certificates(userId: string) {
    return this.certs.filter((c) => c.userId === userId).map(({ userId: _u, ...rest }) => { void _u; return rest; });
  }
  async setConsent(userId: string, certificateId: string, namePublic: boolean) {
    const c = this.certs.find((x) => x.userId === userId && x.certificateId === certificateId);
    if (!c) return false;
    c.namePublic = namePublic;
    return true;
  }
  async revoke(certificateId: string, reason: string, _actor: string) {
    void _actor;
    const c = this.certs.find((x) => x.certificateId === certificateId);
    if (!c) throw new Error("not found");
    if (reason.trim().length < 10) throw new Error("reason too short");
    c.status = "revoked"; c.revokedAt = new Date().toISOString();
  }
  async lookup(certificateId: string): Promise<LookupRow | null> {
    const c = this.certs.find((x) => x.certificateId === certificateId);
    return c ? { certificate_id: c.certificateId, status: c.status, course_title: c.courseTitle, course_slug: c.slug, course_version: c.version, completed_at: c.completedAt, issued_at: c.issuedAt, revoked_at: c.revokedAt, learner_name: c.namePublic ? c.learnerName : null, name_public: c.namePublic, skills: c.skills } : null;
  }
}

/** A ledger stand-in with the same idempotency rule as the unique index of migration 0045, reporting level changes like the real hook. */
export class FakeLedger implements EvidenceRecorder {
  records: Array<EvidenceRecord & { userId: string; authority: "system" }> = [];
  kindsRecorded: string[] = [];
  failNext = false;
  async record(userId: string, intents: EvidenceIntent[]): Promise<EvidenceChange[]> {
    if (this.failNext) { this.failNext = false; throw new Error("ledger down"); }
    const skills = [...new Set(intents.map((i) => i.skill))];
    const mine = () => this.records.filter((r) => r.userId === userId);
    const before: Record<string, Level> = levelsFor(mine(), skills);
    const wrote: boolean[] = [];
    for (const it of intents) {
      const dup = this.records.some((r) => r.userId === userId && r.skill === it.skill && r.kind === it.kind && r.sourceRef === it.sourceRef);
      if (!dup) this.records.push({ id: `e${this.records.length}`, userId, skill: it.skill, kind: it.kind, authority: "system", at: new Date().toISOString(), sourceRef: it.sourceRef });
      this.kindsRecorded.push(it.kind);
      wrote.push(!dup);
    }
    return diffLevels(intents, wrote, before, levelsFor(mine(), skills));
  }
  level(userId: string, skill: string): Level {
    return skillState(skill, this.records.filter((r) => r.userId === userId)).level;
  }
}
