import { randomUUID } from "node:crypto";

/**
 * Artifact upload rules. Files are private (bucket mastery-artifacts), at most 5 MB, from a short allow-list, and the
 * content must match the claimed type. Names are never used as paths: the server picks the object name.
 */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;
/** Stored files a learner may hold at once (the bucket is private paid storage; uploads were otherwise unlimited). */
export const MAX_FILES_PER_LEARNER = 50;
/** True when one more upload would exceed the per-learner file limit. `existing` is the number of objects already stored for the learner. */
export const uploadQuotaReached = (existing: number): boolean => existing >= MAX_FILES_PER_LEARNER;
export const ALLOWED_MIME = ["application/pdf", "image/png", "image/jpeg", "text/plain", "text/markdown", "text/csv", "application/json"] as const;
export type AllowedMime = (typeof ALLOWED_MIME)[number];
const EXT: Record<AllowedMime, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "text/plain": "txt", "text/markdown": "md", "text/csv": "csv", "application/json": "json" };

const startsWith = (b: Uint8Array, sig: number[]) => sig.every((x, i) => b[i] === x);

export type UploadCheck = { ok: true; mime: AllowedMime; objectName: (userId: string) => string } | { ok: false; reason: string };

export function checkUpload(bytes: Uint8Array, claimedMime: string): UploadCheck {
  const mime = claimedMime.split(";")[0].trim().toLowerCase();
  if (!(ALLOWED_MIME as readonly string[]).includes(mime)) return { ok: false, reason: "file type not allowed (PDF, PNG, JPEG, text, Markdown, CSV or JSON)" };
  if (bytes.byteLength === 0) return { ok: false, reason: "file is empty" };
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, reason: "file is larger than 5 MB" };
  const m = mime as AllowedMime;
  if (m === "application/pdf" && !startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return { ok: false, reason: "file is not a PDF" };
  if (m === "image/png" && !startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { ok: false, reason: "file is not a PNG" };
  if (m === "image/jpeg" && !startsWith(bytes, [0xff, 0xd8, 0xff])) return { ok: false, reason: "file is not a JPEG" };
  if (m.startsWith("text/") || m === "application/json") {
    if (bytes.includes(0)) return { ok: false, reason: "text file contains binary data" };
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return { ok: false, reason: "text file is not valid UTF-8" };
    }
    if (m === "application/json") {
      try {
        JSON.parse(new TextDecoder().decode(bytes));
      } catch {
        return { ok: false, reason: "file is not valid JSON" };
      }
    }
  }
  return { ok: true, mime: m, objectName: (userId) => `${userId}/${randomUUID()}.${EXT[m]}` };
}

/** The MIME type implied by a server-chosen object name (the server picked the extension from the checked type). */
export function mimeFromObjectName(name: string): AllowedMime | null {
  const ext = name.split(".").pop()?.toLowerCase();
  const hit = (Object.entries(EXT) as Array<[AllowedMime, string]>).find(([, e]) => e === ext);
  return hit ? hit[0] : null;
}
