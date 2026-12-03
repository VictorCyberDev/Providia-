import { asString, gate, json, learnerFrom, readBody, sameOrigin, see } from "@/lib/learn/http";
import { errorResponse, learnDeps } from "@/lib/learn/runtime";
import { attemptsLeftToday, openAttemptItems, startAssessment, submitAssessment } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";
import { LearnError } from "@/lib/learn/types";

/**
 * The course assessment. The answer key never leaves the server before an attempt is graded.
 *
 *   GET  ?slug=<course>                         the open attempt's questions and shuffled choices (no answers, no explanations) and attempts left today
 *   POST {action:"start", slug}                 start (or resume) an attempt. At most 3 attempts are started per 24 hours per course version.
 *   POST {action:"submit", slug, attemptId, answers:{<itemId>: shownChoiceIndex|null}}   (form: a_<itemId> = shown index)
 *
 * Grading happens once, on the server, against the versioned course file; a graded attempt is immutable. The response to a graded
 * submission is the first place answers and explanations appear.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await learnerFrom(request);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  const course = courseBySlug(new URL(request.url).searchParams.get("slug") ?? "");
  if (!course) return json({ error: "unknown-course" }, 404);
  try {
    const deps = learnDeps();
    const [open, attempts] = await Promise.all([openAttemptItems(deps, who.id, course), deps.store.attempts(who.id, course.slug, course.version)]);
    return json({ course: { slug: course.slug, version: course.version }, passMark: course.assessment.passMark, attemptsLeftToday: attemptsLeftToday(attempts), open });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const body = await readBody(request);
  const course = courseBySlug(asString(body.data.slug));
  const who = await learnerFrom(request);
  if (who === "signed-out" && body.isForm && course) return see(request, `/login?next=${encodeURIComponent(`/app/learn/${course.slug}/assessment`)}`);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  if (!course) return json({ error: "unknown-course", message: "That course does not exist." }, 404);
  const deps = learnDeps();
  const action = asString(body.data.action);
  const page = `/app/learn/${course.slug}/assessment`;

  try {
    if (action === "start") {
      const started = await startAssessment(deps, { userId: who.id, course });
      return body.isForm ? see(request, page) : json({ attemptId: started.attemptId, reused: started.reused, items: started.items });
    }
    if (action === "submit") {
      const attemptId = asString(body.data.attemptId);
      if (!/^[0-9a-f-]{36}$/i.test(attemptId)) throw new LearnError("attempt-not-found", "Attempt not found.");
      let answers: unknown = body.data.answers;
      if (body.isForm) {
        const o: Record<string, number | null> = {};
        for (const it of course.assessment.items) {
          const raw = body.data[`a_${it.id}`];
          o[it.id] = typeof raw === "string" && /^[0-3]$/.test(raw) ? Number(raw) : null;
        }
        answers = o;
      }
      const out = await submitAssessment(deps, { userId: who.id, course, attemptId, answers });
      return body.isForm ? see(request, `${page}?attempt=${attemptId}`) : json(out);
    }
    return json({ error: "unknown-action", message: "Unknown action." }, 400);
  } catch (e) {
    if (body.isForm && e instanceof LearnError) return see(request, `${page}?problem=${e.code}`);
    return errorResponse(e);
  }
}
