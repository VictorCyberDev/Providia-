import { asBool, asString, gate, json, learnerFrom, readBody, sameOrigin, see } from "@/lib/learn/http";
import { errorResponse, learnDeps } from "@/lib/learn/runtime";
import { issueCertificate } from "@/lib/learn/service";
import { courseBySlug } from "@/lib/learn/source";
import { LearnError } from "@/lib/learn/types";
import { isCertificateId, normaliseCertificateId } from "@/domain/learn/completion";

/**
 * Certificates. A certificate is issued only when the database itself re-verifies that every completion requirement holds for the
 * course VERSION; this handler cannot override that. Name display on the public page is the learner's choice and is off by default.
 *
 *   GET  ?slug=<course>                                     my certificate for the current version (or null)
 *   POST {action:"issue", slug, name, namePublic}          issue (idempotent: a second call returns the same certificate)
 *   POST {action:"consent", certificateId, namePublic}     show or hide my name on /verify/<id>
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await learnerFrom(request);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  const course = courseBySlug(new URL(request.url).searchParams.get("slug") ?? "");
  if (!course) return json({ error: "unknown-course" }, 404);
  try {
    const c = await learnDeps().store.certificate(who.id, course.slug, course.version);
    return json({ certificate: c });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const body = await readBody(request);
  const who = await learnerFrom(request);
  const action = asString(body.data.action);
  const course = courseBySlug(asString(body.data.slug));
  if (who === "signed-out" && body.isForm && course) return see(request, `/login?next=${encodeURIComponent(`/app/learn/${course.slug}/certificate`)}`);
  const blocked = gate(who);
  if (blocked || typeof who === "string") return blocked!;
  const deps = learnDeps();

  try {
    if (action === "issue") {
      if (!course) return json({ error: "unknown-course", message: "That course does not exist." }, 404);
      const name = body.data.name ?? who.name;
      try {
        const out = await issueCertificate(deps, { userId: who.id, course, name, namePublic: asBool(body.data.namePublic) });
        return body.isForm ? see(request, `/app/learn/${course.slug}/certificate`) : json(out, out.created ? 201 : 200);
      } catch (e) {
        if (body.isForm && e instanceof LearnError) return see(request, `/app/learn/${course.slug}/certificate?problem=${e.code}`);
        throw e;
      }
    }
    if (action === "consent") {
      const id = normaliseCertificateId(asString(body.data.certificateId));
      if (!isCertificateId(id)) return json({ error: "bad-id", message: "Not a certificate id." }, 400);
      const ok = await deps.store.setConsent(who.id, id, asBool(body.data.namePublic));
      if (!ok) return json({ error: "not-found", message: "Certificate not found." }, 404);
      if (body.isForm) {
        const back = asString(body.data.slug);
        return see(request, courseBySlug(back) ? `/app/learn/${back}/certificate` : "/app/learn");
      }
      return json({ certificateId: id, namePublic: asBool(body.data.namePublic) });
    }
    return json({ error: "unknown-action", message: "Unknown action." }, 400);
  } catch (e) {
    return errorResponse(e);
  }
}
