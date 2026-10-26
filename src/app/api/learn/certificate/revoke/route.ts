import { isCertificateId, normaliseCertificateId } from "@/domain/learn/completion";
import { asString, json, readBody, sameOrigin } from "@/lib/learn/http";
import { errorResponse, learnDeps } from "@/lib/learn/runtime";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { userFromRequest } from "@/lib/supabase/server";

/**
 * Revoke a certificate. Admin accounts only (ADMIN_EMAILS). A reason of at least 10 characters is mandatory, and the database
 * writes an append-only audit row (reason, acting account, time) in the same transaction. The reason is never shown publicly:
 * /verify/<id> only says the certificate is revoked. A revoked certificate cannot be reinstated; issue a new one instead.
 *
 *   POST {certificateId, reason}
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "forbidden", message: "Cross-site request refused." }, 403);
  const who = await userFromRequest(request);
  if (!who) return json({ error: "signed-out", message: "Sign in required." }, 401);
  if (!isConfirmedAdmin(who.user)) return json({ error: "forbidden", message: "Admins only." }, 403);
  const body = await readBody(request);
  const id = normaliseCertificateId(asString(body.data.certificateId));
  const reason = asString(body.data.reason).trim();
  if (!isCertificateId(id)) return json({ error: "bad-id", message: "Not a certificate id." }, 400);
  if (reason.length < 10 || reason.length > 1000) return json({ error: "bad-reason", message: "Give a reason of 10 to 1000 characters." }, 400);
  try {
    await learnDeps().store.revoke(id, reason, who.user.email ?? who.user.id);
    return json({ certificateId: id, status: "revoked" });
  } catch (e) {
    return errorResponse(e);
  }
}
