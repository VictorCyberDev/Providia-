import { adminDb } from "@/lib/collector/db";
import { json, learnerOnly } from "@/lib/mastery/http";
import { checkUpload, MAX_FILE_BYTES, MAX_FILES_PER_LEARNER, uploadQuotaReached } from "@/lib/mastery/uploads";

export const dynamic = "force-dynamic";

/**
 * Upload one private artifact file (5 MB, PDF/PNG/JPEG/text/Markdown/CSV/JSON, content checked against the claimed type).
 * The server chooses the object name under the learner's own folder and returns it; the submission then references it.
 */
export async function POST(request: Request) {
  const who = await learnerOnly(request);
  if ("error" in who) return who.error;
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 4096) return json(413, { reason: "too-large" });
  let file: File | null = null;
  try {
    const form = await request.formData();
    const f = form.get("file");
    file = f instanceof File ? f : null;
  } catch {
    return json(400, { reason: "bad-request" });
  }
  if (!file) return json(400, { reason: "bad-request" });
  // A learner holds at most MAX_FILES_PER_LEARNER stored files, counted from the bucket itself.
  const stored = await adminDb().storage.from("mastery-artifacts").list(who.userId, { limit: MAX_FILES_PER_LEARNER });
  if (stored.error) return json(502, { reason: "unavailable" });
  if (uploadQuotaReached(stored.data?.length ?? 0)) return json(429, { reason: "upload-limit", message: `You can keep at most ${MAX_FILES_PER_LEARNER} uploaded files.` });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUpload(bytes, file.type);
  if (!check.ok) return json(400, { reason: "bad-file", message: check.reason });
  const path = check.objectName(who.userId);
  const { error } = await adminDb().storage.from("mastery-artifacts").upload(path, bytes, { contentType: check.mime, upsert: false });
  if (error) return json(502, { reason: "unavailable" });
  return json(201, { path, mime: check.mime, size: bytes.byteLength });
}
