import { flattenLessons } from "@/domain/learn/progress";
import { asString, gate, json, learnerFrom, readBody, sameOrigin, see } from "@/lib/learn/http";
import { errorResponse, learnDeps } from "@/lib/learn/runtime";
import { courseStatus, ensureVersion, submitCheckpoint } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";
import { LearnError } from "@/lib/learn/types";

/**
 * Enrollment and lesson progress. SERVER-AUTHORITATIVE: the only thing the browser can submit is the choices it made. The server
 * scores them against the course file; a "completed" flag in the body is never read. Works as a plain HTML form post (303 back to the
 * lesson) or as JSON.
 *
 *   GET  ?slug=<course>                              progress, resume point, completion requirements (no answer key)
 *   POST {action:"enroll", slug}                      enrol in the current version
 *   POST {action:"checkpoint", slug, lessonId, answers:[0..3|null, ...]}   (form: q0, q1, ... = chosen index)
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await learnerFrom(request);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  const slug = new URL(request.url).searchParams.get("slug") ?? "";
  const course = courseBySlug(slug);
  if (!course) return json({ error: "unknown-course" }, 404);
  try {
    const s = await courseStatus(learnDeps(), who.id, course);
    return json({
      course: { slug: course.slug, version: course.version },
      enrolled: s.enrolled,
      progress: { lessonsPassed: s.progress.lessonsPassed, lessonsTotal: s.progress.lessonsTotal, percent: s.progress.percent, minutesRemaining: s.progress.minutesRemaining, states: s.progress.states },
      resume: s.resume ? { lessonId: s.resume.id, title: s.resume.title } : null,
      completion: s.completion,
      bestAssessmentScore: s.bestAssessmentScore,
      certificateId: s.certificate?.certificateId ?? null,
    });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const body = await readBody(request);
  const slug = asString(body.data.slug);
  const course = courseBySlug(slug);
  const who = await learnerFrom(request);
  if (who === "signed-out" && body.isForm && course) return see(request, `/login?next=${encodeURIComponent(`/learn/${course.slug}`)}`);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  if (!course) return json({ error: "unknown-course", message: "That course does not exist." }, 404);
  const deps = learnDeps();
  const action = asString(body.data.action);

  try {
    if (action === "enroll") {
      await ensureVersion(deps, course);
      await deps.store.enroll(who.id, course.slug, course.version);
      if (body.isForm) {
        const s = await courseStatus(deps, who.id, course);
        const target = s.resume ?? flattenLessons(course)[0]!;
        return see(request, `/learn/${course.slug}/${target.id}`);
      }
      return json({ enrolled: true, course: { slug: course.slug, version: course.version } });
    }

    if (action === "checkpoint") {
      const lessonId = asString(body.data.lessonId);
      const lesson = course.modules.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
      if (!lesson) throw new LearnError("unknown-lesson", "That lesson is not part of this course.");
      let answers: unknown = body.data.answers;
      if (body.isForm) answers = lesson.checkpoint.map((_, i) => { const raw = body.data[`q${i}`]; return typeof raw === "string" && /^[0-3]$/.test(raw) ? Number(raw) : null; });
      try {
        const out = await submitCheckpoint(deps, { userId: who.id, course, lessonId, answers });
        if (body.isForm) return see(request, `/learn/${course.slug}/${lessonId}?checked=1#checkpoint`);
        return json(out);
      } catch (e) {
        if (body.isForm && e instanceof LearnError) return see(request, `/learn/${course.slug}/${lessonId}?problem=${e.code}#checkpoint`);
        throw e;
      }
    }

    return json({ error: "unknown-action", message: "Unknown action." }, 400);
  } catch (e) {
    if (e instanceof LearnError && body.isForm) return see(request, `/learn/${course.slug}?problem=${e.code}`);
    return errorResponse(e);
  }
}
