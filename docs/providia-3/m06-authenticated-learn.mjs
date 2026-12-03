import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { shortCourseSchema } from "../../src/domain/learn/course.ts";
import { SIGNUP_TERMS_VERSION } from "../../src/lib/auth/signup-terms-version.ts";

const app = process.env.NEXT_PUBLIC_SITE_URL ?? "";
const db = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SECRET_KEY;
assert.match(app, /^http:\/\/127\.0\.0\.1:3137$/);
assert.match(db, /^http:\/\/(?:127\.0\.0\.1|localhost):54321$/);
assert.ok(process.env.CI === "true" && process.env.SIGNUP_COMPLETION_GATE === "1" && anon && service);
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(db, service, options);
const course = shortCourseSchema.parse(JSON.parse(readFileSync(new URL("../../content/courses/_drafts/verify-one-scholarship-deadline.json", import.meta.url), "utf8")));
const slug = course.slug;
const lessons = course.modules.flatMap((m) => m.lessons);
const progress = "/api/learn/progress";
const assessment = "/api/learn/assessment";
const certificate = "/api/learn/certificate";
const query = `?slug=${slug}`;

async function call(path, status, { token, data } = {}) {
  // Server-side bearer clients do not send a browser Origin. This rehearsal uses that supported mode only for the signup step; Learn calls retain the app Origin.
  const headers = { ...(path === "/api/profile/signup-completion" ? {} : { Origin: app }), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (data !== undefined) headers["Content-Type"] = "application/json";
  const r = await fetch(app + path, { method: data === undefined ? "GET" : "POST", headers, ...(data !== undefined ? { body: JSON.stringify(data) } : {}), redirect: "error" });
  const parsed = await r.json().catch(() => null);
  assert.equal(r.status, status, `${path} (${data?.action ?? (data === undefined ? "GET" : "POST")}): got ${r.status}, reason ${parsed?.reason ?? parsed?.error ?? "unknown"}`);
  return parsed;
}

async function fixtureUser(role, country) {
  const email = role === "reviewer" ? "m06-reviewer@example.test" : `learn-${role}-${randomUUID()}@example.test`;
  const password = `Learn!a9-${randomUUID()}`;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  assert.ok(created.data.user?.id && !created.error, "local administrative fixture creation failed");
  const client = createClient(db, anon, options);
  const signed = await client.auth.signInWithPassword({ email, password });
  const token = signed.data.session?.access_token;
  const id = signed.data.user?.id;
  assert.ok(token && id === created.data.user.id && !signed.error, "local synthetic password auth failed");
  const before = await call(progress + query, 401, { token });
  assert.equal(before.error, "signed-out");
  const out = await call("/api/profile/signup-completion", 200, { token, data: {
    country, countrySource: "manual", terms: true, termsVersion: SIGNUP_TERMS_VERSION,
  } });
  assert.deepEqual(out, { completed: true, country });
  return { id, token, client };
}

try {
  assert.equal((await call(progress + query, 401)).error, "signed-out");
  const primary = await fixtureUser("owner", "NG");
  const other = await fixtureUser("peer", "CA");
  const reviewer = await fixtureUser("reviewer", "GB");
  const owner = (path, status, data) => call(path, status, { token: primary.token, data });
  const peer = (path, status, data) => call(path, status, { token: other.token, data });
  assert.equal((await owner(progress + query, 200)).progress.lessonsPassed, 0);
  assert.equal((await owner(progress, 200, { action: "enroll", slug })).enrolled, true);
  const first = lessons[0];
  const wrong = first.checkpoint.map((q) => (q.answer + 1) % q.choices.length);
  const notPassed = await owner(progress, 200, {
    action: "checkpoint", slug, lessonId: first.id, answers: wrong,
  });
  assert.equal(notPassed.thisAttemptPassed, false);
  assert.equal(notPassed.progress.lessonsPassed, 0);

  for (const lesson of lessons) {
    const right = await owner(progress, 200, {
      action: "checkpoint", slug, lessonId: lesson.id, answers: lesson.checkpoint.map((q) => q.answer),
    });
    assert.equal(right.thisAttemptPassed, true);
  }
  const savedProgress = await owner(progress + query, 200);
  assert.equal(savedProgress.progress.lessonsPassed, lessons.length);
  assert.equal(savedProgress.completion.complete, false);

  const attempt = await owner(assessment, 200, { action: "start", slug });
  assert.ok(attempt.attemptId);
  assert.equal(attempt.items.length, course.assessment.items.length);
  assert.ok(attempt.items.every((item) => !("answer" in item) && !("explanation" in item)));
  assert.equal((await peer(assessment + query, 200)).open, null, "peer should never receive the first learner's open attempt");
  const answers = Object.fromEntries(attempt.items.map((item) => {
    const original = course.assessment.items.find((q) => q.id === item.id);
    const shown = item.choices.indexOf(original.choices[original.answer]);
    assert.ok(shown >= 0);
    return [item.id, shown];
  }));
  const graded = await owner(assessment, 200, { action: "submit", slug, attemptId: attempt.attemptId, answers });
  assert.equal(graded.result.score, 1);
  assert.equal(graded.result.passed, true);
  assert.deepEqual(graded.completion, { complete: false, certificateEligible: false });
  const stillNotComplete = await owner(progress + query, 200);
  assert.equal(stillNotComplete.bestAssessmentScore, 1);
  assert.equal(stillNotComplete.completion.requirements.find((r) => r.key === "project")?.met, false);
  assert.equal(stillNotComplete.certificateId, null);
  const refused = await owner(certificate, 409, { action: "issue", slug, name: "Synthetic Learner", namePublic: false });
  assert.equal(refused.error, "not-complete");
  const empty = await peer(progress + query, 200);
  assert.equal(empty.enrolled, false);
  assert.equal(empty.progress.lessonsPassed, 0);

  for (const [table, count] of [["learn_enrollments", 1], ["learn_lesson_progress", lessons.length], ["learn_assessment_attempts", 1]]) {
    const [own, otherView] = await Promise.all([
      primary.client.from(table).select("user_id").eq("slug", slug),
      other.client.from(table).select("user_id").eq("slug", slug),
    ]);
    assert.ok(!own.error && !otherView.error, `authenticated REST read failed for ${table}`);
    assert.equal(own.data.length, count);
    assert.ok(own.data.every((row) => row.user_id === primary.id));
    assert.deepEqual(otherView.data, [], `non-owner RLS read exposed ${table}`);
  }
  assert.equal((await admin.from("learn_accepted_projects").select("user_id").eq("user_id", primary.id)).data?.length, 0);

  // Fictional coursework, authored for this fixture. Neither applicant records nor third-party AI are used.
  const work = {
    taskKind: "course_project", courseSlug: slug,
    deliverables: [
      "The old Riverland headline treats the invited form as an ordinary opening. Replace it with a correction that names the current cycle, identifies applicants who first qualified, and separately records the prerequisite deadline. Record the original language and evidence retrieval date beside each source. Preserve the former version in the history. Do not direct an uninvited candidate to the late form; send them to the provider's earlier eligibility instructions, and ask about any unresolved route before sharing.",
      "Northbank row E specifies local midnight plus thirty minutes with a positive two hour offset on January twelve. Subtracting two hours yields January eleven at twenty two thirty UTC. That day rollover belongs only to row E. Row C supplies a date, but the page does not establish a clock time, cutoff zone, or accepted form window. Keep it date only and request exact closing details from the named provider before promising a normalized instant."
    ]
  };
  const submissions = "/api/mastery/submissions";
  const pending = await owner(submissions, 201, work);
  assert.equal(pending.submission.status, "pending_review");
  assert.equal(pending.submission.authority, null);
  assert.equal(pending.submission.checks.filter((x) => x.required).every((x) => x.passed), true);
  const queue = "/api/mastery/review";
  const review = queue + "/" + pending.submissionId;
  await peer(queue, 403);
  await peer(review, 403, { decision: "approve" });
  assert.equal((await owner(certificate, 409, { action: "issue", slug, name: "Synthetic Learner", namePublic: false })).error, "not-complete");

  const reviewerCall = (path, status, data) => call(path, status, { token: reviewer.token, data });
  const queued = (await reviewerCall(queue, 200)).items.find((x) => x.submission.id === pending.submissionId);
  assert.equal(queued.learnerId, primary.id);
  assert.equal(queued.criteria.length, course.project.rubric.length);
  const scores = Object.fromEntries(queued.criteria.map((x) => [x.id, 1]));
  const approved = await reviewerCall(review, 200, { decision: "approve", scores, note: "Synthetic exercise; matches the dated correction and UTC conversion rubric." });
  assert.equal(approved.submission.status, "accepted");
  assert.equal(approved.submission.authority, "reviewer");
  assert.equal((await owner(progress + query, 200)).completion.complete, true);
  assert.equal((await peer(progress + query, 200)).completion.complete, false);
  const seam = await admin.from("learn_accepted_projects").select("user_id,course_slug,course_version,authority").eq("submission_id", pending.submissionId).single();
  assert.ifError(seam.error);
  assert.deepEqual(seam.data, { user_id: primary.id, course_slug: slug, course_version: course.version, authority: "reviewer" });
  const issue = { action: "issue", slug, name: "Synthetic Learner", namePublic: false };
  const issued = await owner(certificate, 201, issue);
  assert.equal(issued.status, "valid");
  assert.equal(issued.created, true);
  assert.equal((await owner(certificate, 200, issue)).certificateId, issued.certificateId);
  assert.equal((await peer(certificate + query, 200)).certificate, null);
  const verify = async (nameVisible) => {
    const verified = await fetch(app + "/verify/" + issued.certificateId);
    assert.equal(verified.status, 200);
    const html = await verified.text();
    assert.match(html, /This certificate is valid/);
    assert.equal(html.includes("Synthetic Learner"), nameVisible);
  };
  await verify(false);
  const consent = { action: "consent", certificateId: issued.certificateId, namePublic: true };
  await peer(certificate, 404, consent);
  await owner(certificate, 200, consent);
  await verify(true);
  await owner(certificate, 200, { ...consent, namePublic: false });
  await verify(false);
  console.log("PASS: actual reviewer queue and approval, exact-version completion, certificate issuance and idempotence, owner-only consent, and public name hidden/shown/hidden");
  console.log("PASS: three local synthetic identities, signup gate, enrollment, durable checkpoints, shuffled assessment, project/certificate gate and 3 owner-only RLS reads");
} catch (error) {
  // Do not serialize Supabase sessions, headers, passwords or response objects into CI output.
  console.error(error instanceof Error ? error.message : "isolated rehearsal failed");
  process.exitCode = 1;
}
