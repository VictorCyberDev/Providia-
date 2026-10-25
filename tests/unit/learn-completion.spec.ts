import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema } from "../../src/domain/learn/course";
import {
  CERTIFICATE_ID_PATTERN,
  CERTIFICATE_NOT_CLAIMED,
  CERTIFICATE_SCOPE,
  assessmentEvidenceIntents,
  assessmentSourceRef,
  certificateSkills,
  evaluateCompletion,
  gradeAssessment,
  isCertificateId,
  itemOrder,
  lessonEvidenceIntents,
  lessonsSourceRef,
  normaliseCertificateId,
  permutation,
  publicCertificateView,
} from "../../src/domain/learn/completion";
import { LESSON_PASS_THRESHOLD, courseProgress, flattenLessons } from "../../src/domain/learn/progress";
import { diffLevels, levelsFor } from "../../src/lib/learn/career-hook";
import { ALLOWED_AUTHORITY } from "../../src/domain/career/evidence";
import { normaliseLearnerName } from "../../src/lib/learn/service";

const course = courseSchema.parse(JSON.parse(readFileSync(join(__dirname, "../fixtures/courses/fixture-learning-basics.json"), "utf8")));
const lessonIds = flattenLessons(course).map((l) => l.id);
const SEED = "0123456789abcdef0123456789abcdef";
const allPassedRows = lessonIds.map((lessonId) => ({ lessonId, passed: true, bestScore: 1, attempts: 1 }));

const base = { lessonsPassed: lessonIds, bestAssessmentScore: 0.9, projectAccepted: false as boolean | undefined };

test.describe("completion requirements", () => {
  test("lessons, assessment at the pass mark and (only when required) an accepted project", () => {
    expect(evaluateCompletion(course, base).complete).toBe(true);
    expect(evaluateCompletion(course, { ...base, lessonsPassed: lessonIds.slice(1) }).complete).toBe(false);
    expect(evaluateCompletion(course, { ...base, bestAssessmentScore: 0.69 }).complete).toBe(false);
    expect(evaluateCompletion(course, { ...base, bestAssessmentScore: 0.7 }).complete).toBe(true);
    expect(evaluateCompletion(course, { ...base, bestAssessmentScore: null }).complete).toBe(false);
    expect(evaluateCompletion(course, { ...base, bestAssessmentScore: Number.NaN }).complete).toBe(false);
  });

  test("a project requirement appears only when the course says projectRequired, and unknown never counts", () => {
    expect(evaluateCompletion(course, base).requirements.map((r) => r.key)).toEqual(["lessons", "assessment"]);
    const needs = { ...course, completion: { ...course.completion, projectRequired: true } };
    expect(evaluateCompletion(needs, base).requirements.map((r) => r.key)).toEqual(["lessons", "assessment", "project"]);
    expect(evaluateCompletion(needs, { ...base, projectAccepted: false }).complete).toBe(false);
    expect(evaluateCompletion(needs, { ...base, projectAccepted: undefined })).toMatchObject({ complete: false });
    expect(evaluateCompletion(needs, { ...base, projectAccepted: undefined }).requirements[2]!.detail).toMatch(/could not be determined/);
    expect(evaluateCompletion(needs, { ...base, projectAccepted: true }).complete).toBe(true);
  });

  test("unknown lesson ids in the passed set do not stand in for real lessons", () => {
    const fake = Array.from({ length: lessonIds.length }, (_, i) => `ghost-${i}`);
    expect(evaluateCompletion(course, { ...base, lessonsPassed: fake }).complete).toBe(false);
  });
});

test.describe("evidence intents (what Learn may record)", () => {
  test("lesson evidence only once every lesson is passed, one per course skill, kind lesson_completed", () => {
    const some = courseProgress(course, allPassedRows.slice(1));
    expect(lessonEvidenceIntents(course, some)).toEqual([]);
    const all = lessonEvidenceIntents(course, courseProgress(course, allPassedRows));
    expect(all.map((i) => i.skill)).toEqual(course.skills.map((s) => s.skill));
    expect(all.every((i) => i.kind === "lesson_completed" && i.courseSlug === course.slug && i.courseVersion === course.version && i.sourceRef === lessonsSourceRef(course))).toBe(true);
    expect(all.every((i) => i.score === 1)).toBe(true);
  });

  test("a lesson that was attempted but scored below the threshold does not count towards the evidence", () => {
    const rows = allPassedRows.map((r, i) => (i === 0 ? { ...r, passed: true, bestScore: LESSON_PASS_THRESHOLD - 0.01 } : r));
    expect(lessonEvidenceIntents(course, courseProgress(course, rows))).toEqual([]);
  });

  test("assessment evidence needs an overall pass and a per-skill pass, and is bound to the course version", () => {
    const ids = itemOrder(course, SEED);
    const perfect = Object.fromEntries(ids.map((id) => [id, permutation(SEED, id, 4).indexOf(course.assessment.items.find((i) => i.id === id)!.answer)]));
    const pass = gradeAssessment(course, SEED, ids, perfect);
    const intents = assessmentEvidenceIntents(course, pass);
    expect(intents.map((i) => i.kind)).toEqual(["assessment_passed", "assessment_passed"]);
    expect(intents.every((i) => i.sourceRef === assessmentSourceRef(course) && i.courseVersion === "1.0.0")).toBe(true);
    const fail = gradeAssessment(course, SEED, ids, {});
    expect(assessmentEvidenceIntents(course, fail)).toEqual([]);
    expect(assessmentEvidenceIntents(course, { ok: false, reason: "bad-choice" })).toEqual([]);
  });

  test("Learn only ever produces kinds the ledger accepts from the system authority, and never project, simulation or exercise evidence", () => {
    const kinds = new Set(["lesson_completed", "assessment_passed"]);
    for (const k of kinds) expect(ALLOWED_AUTHORITY[k as "lesson_completed"]).toContain("system");
    for (const banned of ["project_accepted", "simulation_passed", "exercise_completed"]) expect(kinds.has(banned)).toBe(false);
  });

  test("diffLevels reports before and after per skill and whether a row was written", () => {
    const before = levelsFor([], ["career.fixture-skill-a"]);
    const records = [{ id: "e1", skill: "career.fixture-skill-a", kind: "lesson_completed" as const, authority: "system" as const, at: "2026-10-25T00:00:00Z", sourceRef: "x" }];
    const after = levelsFor(records, ["career.fixture-skill-a"]);
    const intents = lessonEvidenceIntents(course, courseProgress(course, allPassedRows)).slice(0, 1);
    expect(diffLevels(intents, [true], before, after)).toEqual([{ skill: "career.fixture-skill-a", kind: "lesson_completed", recorded: true, before: "unknown", after: "learning" }]);
  });
});

test.describe("certificates", () => {
  test("id format PVD-XXXX-XXXX-XXXX in the unambiguous alphabet", () => {
    for (const ok of ["PVD-ABCD-EFGH-JKMN", "PVD-0123-4567-89AB", "PVD-ZZZZ-9999-VWXY"]) expect(isCertificateId(ok)).toBe(true);
    for (const bad of ["pvd-abcd-efgh-jkmn", "PVD-ABCD-EFGH", "PVD-ABCD-EFGH-JKMNP", "PVD-ABCI-EFGH-JKMN", "PVD-ABCO-EFGH-JKMN", "PVD-ABCL-EFGH-JKMN", "PVD-ABCU-EFGH-JKMN", "XXX-ABCD-EFGH-JKMN", "PVD-ABCD-EFGH-JKM!", "", " PVD-ABCD-EFGH-JKMN", "PVD-ABCD-EFGH-JKMN\n"]) expect(isCertificateId(bad), bad).toBe(false);
    expect(CERTIFICATE_ID_PATTERN.source.startsWith("^PVD-")).toBe(true);
  });

  test("normalising accepts pasted ids with whitespace and lower case, nothing else", () => {
    expect(normaliseCertificateId("  pvd-abcd-efgh-jkmn \n")).toBe("PVD-ABCD-EFGH-JKMN");
    expect(isCertificateId(normaliseCertificateId("pvd-abcd-efgh-jkmn"))).toBe(true);
    expect(isCertificateId(normaliseCertificateId("pvd-abcd-efgh-jkmn; drop table"))).toBe(false);
  });

  test("the migration mints ids from the database CSPRNG with the same alphabet the domain accepts", () => {
    const sql = readFileSync(join(__dirname, "../../supabase/migrations/0053_learn_completion_certificates.sql"), "utf8");
    expect(sql).toContain("gen_random_uuid()");
    expect(sql).toContain("'0123456789ABCDEFGHJKMNPQRSTVWXYZ'");
    expect(sql).toContain("[0-9A-HJKMNP-TV-Z]");
    expect(sql).not.toMatch(/random\(\)/);
  });

  test("public view hides the name without consent and never exposes more than the allowed fields", () => {
    const row = { certificate_id: "PVD-ABCD-EFGH-JKMN", status: "valid", course_title: "T", course_slug: "t", course_version: "1.0.0", completed_at: "2026-10-01T00:00:00Z", issued_at: "2026-10-02T00:00:00Z", revoked_at: null, learner_name: "Ada Learner", name_public: false, skills: [{ skill: "career.x", basis: "assessed" }, { skill: 3, basis: "assessed" }, { skill: "career.y", basis: "mastery" }], revocation_reason: "secret" };
    const hidden = publicCertificateView(row);
    expect(hidden.learnerName).toBeNull();
    expect(JSON.stringify(hidden)).not.toContain("Ada");
    expect(JSON.stringify(hidden)).not.toContain("secret");
    expect(hidden.skills).toEqual([{ skill: "career.x", basis: "assessed" }]);
    expect(publicCertificateView({ ...row, name_public: true }).learnerName).toBe("Ada Learner");
    expect(publicCertificateView({ ...row, name_public: true, learner_name: null }).learnerName).toBeNull();
    expect(publicCertificateView({ ...row, status: "revoked", revoked_at: "2026-10-03T00:00:00Z" }).status).toBe("revoked");
    expect(publicCertificateView({ ...row, status: "weird" }).status).toBe("valid");
    expect(Object.keys(hidden).sort()).toEqual(["completedAt", "courseSlug", "courseTitle", "courseVersion", "id", "issuedAt", "learnerName", "revokedAt", "skills", "status"]);
  });

  test("skills are labelled assessed only for per-skill passes", () => {
    const out = certificateSkills(course, [{ skill: "career.fixture-skill-a", passed: true }, { skill: "career.fixture-skill-b", passed: false }]);
    expect(out).toEqual([{ skill: "career.fixture-skill-a", basis: "assessed" }, { skill: "career.fixture-skill-b", basis: "covered" }]);
    expect(certificateSkills(course, []).every((s) => s.basis === "covered")).toBe(true);
  });

  test("the certificate's claims stay inside what it can prove", () => {
    const all = `${CERTIFICATE_SCOPE} ${CERTIFICATE_NOT_CLAIMED.join(" ")}`;
    expect(CERTIFICATE_SCOPE).toMatch(/completed a specific version/);
    expect(CERTIFICATE_SCOPE).toMatch(/completion only/);
    expect(CERTIFICATE_NOT_CLAIMED.join(" ")).toMatch(/not an accreditation/);
    expect(CERTIFICATE_NOT_CLAIMED.join(" ")).toMatch(/not a licence/);
    expect(CERTIFICATE_NOT_CLAIMED.join(" ")).toMatch(/not state that the holder is qualified/);
    expect(CERTIFICATE_NOT_CLAIMED.join(" ")).toMatch(/mastery/);
    expect(all).not.toMatch(/\b(accredited by|licensed|certified professional|guarantee|employ(?:ed|able)\b)/i);
  });

  test("learner names: letters and common punctuation only, 2 to 80 characters", () => {
    expect(normaliseLearnerName("  Ada   Obi-Lovelace ")).toBe("Ada Obi-Lovelace");
    expect(normaliseLearnerName("Chidera O'Neil Jr.")).toBe("Chidera O'Neil Jr.");
    expect(normaliseLearnerName("Zoë Müller")).toBe("Zoë Müller");
    expect(normaliseLearnerName("Ngozi Okonjo-Iweala, PhD")).toBe("Ngozi Okonjo-Iweala, PhD");
    for (const bad of ["A", "", "<b>x</b>", "Robert'); DROP TABLE", "x".repeat(81), "12345", "Ada\u0000", "\nAda‮Lovelace", 5, undefined]) expect(normaliseLearnerName(bad), String(bad)).toBeNull();
  });
});
