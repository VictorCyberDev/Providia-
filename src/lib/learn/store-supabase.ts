import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "@/lib/collector/db";
import type { SkillScore } from "@/domain/learn/completion";
import {
  LearnError,
  type AttemptRow,
  type CertificateRow,
  type CheckpointRecorded,
  type CompletionVerification,
  type EnrollmentRow,
  type LearnStore,
  type LookupRow,
  type StoredLessonRow,
} from "./types";

/**
 * Persistence through the service role, using ONLY the security-definer functions of migrations 0050-0053 for writes
 * (clients and this code have no direct write grants) and plain selects for reads. Server only.
 */
type Json = Record<string, unknown>;

function fail(error: { message: string }, what: string): never {
  const m = error.message ?? "";
  if (m.startsWith("rate_limited")) throw new LearnError("rate-limited", m.replace(/^rate_limited:\s*/, ""));
  if (m.startsWith("already_graded")) throw new LearnError("attempt-not-open", "This attempt has already been graded.");
  if (m.startsWith("not_complete")) throw new LearnError("not-complete", "The completion requirements are not satisfied.");
  if (m.startsWith("already_revoked")) throw new LearnError("conflict", "This certificate is already revoked.");
  if (m === "attempt not found") throw new LearnError("attempt-not-found", "Attempt not found.");
  throw new LearnError("unavailable", `${what} failed`);
}

const num = (v: unknown): number => (typeof v === "number" ? v : Number(v));
const toVerification = (j: Json): CompletionVerification => ({
  complete: j.complete === true,
  lessonsOk: j.lessons_ok === true,
  assessmentOk: j.assessment_ok === true,
  projectOk: j.project_ok === true,
  bestAttemptId: (j.best_attempt_id as string | null) ?? null,
  bestScore: j.best_score === null || j.best_score === undefined ? null : num(j.best_score),
  ...(typeof j.completion_id === "string" ? { completionId: j.completion_id } : {}),
});

const toEnrollment = (r: Json): EnrollmentRow => ({ slug: r.slug as string, version: r.version as string, enrolledAt: r.enrolled_at as string, lastLessonId: (r.last_lesson_id as string | null) ?? null, lastSeenAt: (r.last_seen_at as string | null) ?? null });

const toCertificate = (r: Json): CertificateRow => ({
  certificateId: r.certificate_id as string,
  slug: r.slug as string,
  version: r.version as string,
  learnerName: r.learner_name as string,
  namePublic: r.name_public === true,
  courseTitle: r.course_title as string,
  skills: r.skills,
  completedAt: r.completed_at as string,
  issuedAt: r.issued_at as string,
  status: r.status === "revoked" ? "revoked" : "valid",
  revokedAt: (r.revoked_at as string | null) ?? null,
});

const CERT_COLS = "certificate_id, slug, version, learner_name, name_public, course_title, skills, completed_at, issued_at, status, revoked_at";

export function supabaseStore(db: SupabaseClient = adminDb()): LearnStore {
  async function attemptFrom(r: Json): Promise<AttemptRow> {
    let answers: Record<string, number | null> = {};
    if (r.status === "graded") {
      const { data, error } = await db.from("learn_assessment_answers").select("item_id, choice").eq("attempt_id", r.id as string);
      if (error) fail(error, "read answers");
      answers = Object.fromEntries((data ?? []).map((a) => [a.item_id as string, (a.choice as number | null) ?? null]));
    }
    return {
      id: r.id as string,
      slug: r.slug as string,
      version: r.version as string,
      seed: r.seed as string,
      itemIds: r.item_ids as string[],
      status: r.status as AttemptRow["status"],
      startedAt: r.started_at as string,
      submittedAt: (r.submitted_at as string | null) ?? null,
      correct: r.correct === null ? null : num(r.correct),
      total: r.total === null ? null : num(r.total),
      score: r.score === null ? null : num(r.score),
      passed: (r.passed as boolean | null) ?? null,
      skillScores: Array.isArray(r.skill_scores) ? (r.skill_scores as SkillScore[]) : [],
      answers,
    };
  }
  const ATTEMPT_COLS = "id, slug, version, seed, item_ids, status, started_at, submitted_at, correct, total, score, passed, skill_scores";

  return {
    async registerVersion(s) {
      const { data, error } = await db.rpc("learn_register_course_version", { p_slug: s.slug, p_version: s.version, p_hash: s.contentHash, p_title: s.title, p_lesson_ids: s.lessonIds, p_skills: s.skills, p_pass_mark: s.passMark, p_project_required: s.projectRequired, p_item_count: s.itemCount });
      if (error) fail(error, "register course version");
      return data === true;
    },
    async enroll(userId, slug, version) {
      const { error } = await db.rpc("learn_enroll", { p_user: userId, p_slug: slug, p_version: version });
      if (error) fail(error, "enroll");
    },
    async recordCheckpoint(i) {
      const { data, error } = await db.rpc("learn_record_checkpoint", { p_user: i.userId, p_slug: i.slug, p_version: i.version, p_lesson_id: i.lessonId, p_correct: i.correct, p_total: i.total, p_answers: i.answers });
      if (error) fail(error, "record checkpoint");
      const j = data as Json;
      const out: CheckpointRecorded = { passed: j.passed === true, thisAttemptPassed: j.this_attempt_passed === true, bestScore: num(j.best_score), attempts: num(j.attempts), lessonsPassed: num(j.lessons_passed), lessonsTotal: num(j.lessons_total) };
      return out;
    },
    async lessonRows(userId, slug, version) {
      const { data, error } = await db.from("learn_lesson_progress").select("lesson_id, passed, best_score, attempts, last_answers").eq("user_id", userId).eq("slug", slug).eq("version", version);
      if (error) fail(error, "read lesson progress");
      return (data ?? []).map((r): StoredLessonRow => ({ lessonId: r.lesson_id as string, passed: r.passed === true, bestScore: r.best_score === null ? null : num(r.best_score), attempts: num(r.attempts), lastAnswers: Array.isArray(r.last_answers) ? (r.last_answers as StoredLessonRow["lastAnswers"]) : [] }));
    },
    async enrollment(userId, slug, version) {
      const { data, error } = await db.from("learn_enrollments").select("slug, version, enrolled_at, last_lesson_id, last_seen_at").eq("user_id", userId).eq("slug", slug).eq("version", version).maybeSingle();
      if (error) fail(error, "read enrollment");
      return data ? toEnrollment(data) : null;
    },
    async enrollments(userId) {
      const { data, error } = await db.from("learn_enrollments").select("slug, version, enrolled_at, last_lesson_id, last_seen_at").eq("user_id", userId).order("last_seen_at", { ascending: false, nullsFirst: false }).limit(200);
      if (error) fail(error, "read enrollments");
      return (data ?? []).map(toEnrollment);
    },
    async touch(userId, slug, version, lessonId) {
      const { data, error } = await db.rpc("learn_touch", { p_user: userId, p_slug: slug, p_version: version, p_lesson_id: lessonId });
      if (error) fail(error, "touch session");
      return data === true;
    },
    async startAttempt(i) {
      const { data, error } = await db.rpc("learn_start_attempt", { p_user: i.userId, p_slug: i.slug, p_version: i.version, p_seed: i.seed, p_item_ids: i.itemIds, p_max_per_day: i.maxPerDay });
      if (error) fail(error, "start attempt");
      const j = data as Json;
      return { attemptId: j.attempt_id as string, seed: j.seed as string, itemIds: j.item_ids as string[], startedAt: j.started_at as string, reused: j.reused === true };
    },
    async attempt(userId, attemptId) {
      const { data, error } = await db.from("learn_assessment_attempts").select(ATTEMPT_COLS).eq("id", attemptId).eq("user_id", userId).maybeSingle();
      if (error) fail(error, "read attempt");
      return data ? attemptFrom(data) : null;
    },
    async attempts(userId, slug, version) {
      const { data, error } = await db.from("learn_assessment_attempts").select(ATTEMPT_COLS).eq("user_id", userId).eq("slug", slug).eq("version", version).order("started_at", { ascending: false }).limit(20);
      if (error) fail(error, "read attempts");
      return Promise.all((data ?? []).map(attemptFrom));
    },
    async gradeAttempt(i) {
      const { data, error } = await db.rpc("learn_grade_attempt", { p_user: i.userId, p_attempt: i.attemptId, p_answers: i.rows, p_skill_scores: i.skillScores });
      if (error) fail(error, "grade attempt");
      const j = data as Json;
      return { correct: num(j.correct), total: num(j.total), score: num(j.score), passed: j.passed === true };
    },
    async verifyCompletion(userId, slug, version, projectAccepted) {
      const { data, error } = await db.rpc("learn_verify_completion", { p_user: userId, p_slug: slug, p_version: version, p_project_accepted: projectAccepted });
      if (error) fail(error, "verify completion");
      return toVerification(data as Json);
    },
    async completeCourse(userId, slug, version, projectAccepted) {
      const { data, error } = await db.rpc("learn_complete_course", { p_user: userId, p_slug: slug, p_version: version, p_project_accepted: projectAccepted });
      if (error) fail(error, "complete course");
      return toVerification(data as Json);
    },
    async issueCertificate(i) {
      const { data, error } = await db.rpc("learn_issue_certificate", { p_user: i.userId, p_slug: i.slug, p_version: i.version, p_name: i.name, p_name_public: i.namePublic, p_skills: i.skills, p_project_accepted: i.projectAccepted });
      if (error) fail(error, "issue certificate");
      const j = data as Json;
      return { certificateId: j.certificate_id as string, created: j.created === true, status: String(j.status) };
    },
    async certificate(userId, slug, version) {
      const { data, error } = await db.from("learn_course_certificates").select(CERT_COLS).eq("user_id", userId).eq("slug", slug).eq("version", version).maybeSingle();
      if (error) fail(error, "read certificate");
      return data ? toCertificate(data) : null;
    },
    async certificates(userId) {
      const { data, error } = await db.from("learn_course_certificates").select(CERT_COLS).eq("user_id", userId).order("issued_at", { ascending: false }).limit(200);
      if (error) fail(error, "read certificates");
      return (data ?? []).map(toCertificate);
    },
    async setConsent(userId, certificateId, namePublic) {
      const { data, error } = await db.rpc("learn_set_certificate_consent", { p_user: userId, p_certificate_id: certificateId, p_name_public: namePublic });
      if (error) fail(error, "set consent");
      return data === true;
    },
    async revoke(certificateId, reason, actor) {
      const { error } = await db.rpc("learn_revoke_certificate", { p_certificate_id: certificateId, p_reason: reason, p_actor: actor });
      if (error) fail(error, "revoke certificate");
    },
    async lookup(certificateId) {
      const { data, error } = await db.rpc("learn_lookup_certificate", { p_certificate_id: certificateId });
      if (error) fail(error, "look up certificate");
      const row = Array.isArray(data) ? data[0] : data;
      return row ? (row as LookupRow) : null;
    },
  };
}
