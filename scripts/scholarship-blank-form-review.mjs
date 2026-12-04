// Offline-only review receipt; not a parser, seal, ingest, or publication API.
import { createHash } from "node:crypto";

const HEX = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const LABEL_IDS = new Set(["programme", "deadline", "enrollment-proof", "study-progress", "submit"]);
const REVIEW_KEYS = new Set(["role", "programme", "deadline", "artifactByteSha256", "sponsorLinkByteSha256",
  "reviewerId", "reviewedAtUtc", "officialLinkVerified", "sameProgrammeAndDeadline", "oneVisibleBlankForm",
  "controlsEmpty", "loginRequired", "controls", "visibleLabelIds"]);
const CONTROL_KEYS = new Set(["upload", "submit"]);
const POLICY_KEYS = new Set(["sponsorPageUrl", "formUrl", "programme", "deadline", "minimumUploads"]);
const CAPTURE_KEYS = new Set(["sourceUrl", "finalUrl", "method", "httpStatus", "contentType",
  "captureKind", "checkedAtUtc"]);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const scopedKeys = (x, allowed) => !!x && typeof x === "object" && !Array.isArray(x) &&
  Object.keys(x).length === allowed.size && Object.keys(x).every((k) => allowed.has(k));
const hold = (reason) => ({ role: "officialBlankForm", outcome: "hold", reason, publicationEligible: false });
function instant(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString() === value ? t : null;
}
function dateOnly(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && instant(value + "T00:00:00.000Z") !== null;
}
function cleanUrl(raw) {
  if (typeof raw !== "string") return null;
  try {
    const x = new URL(raw);
    if (x.href !== raw || x.protocol !== "https:" || x.username || x.password || x.port || x.search || x.hash ||
        !/^(?:[a-z][a-z0-9-]*\.)+[a-z]{2,}$/.test(x.hostname) || /\.(?:local|localhost|internal|test|invalid)$/.test(x.hostname)) return null;
    return x;
  } catch { return null; }
}
function safeTransport(c, expected) {
  return scopedKeys(c, CAPTURE_KEYS) && c.sourceUrl === expected && c.finalUrl === expected && c.method === "GET" &&
    c.httpStatus === 200 && c.captureKind === "response-html" &&
    typeof c.contentType === "string" && /^text\/html(?:$|\s*;)/i.test(c.contentType) && instant(c.checkedAtUtc) !== null;
}
function freshOrder(values, nowUtc) {
  const now = instant(nowUtc);
  const times = values.map(instant);
  return now !== null && times.every((t) => t !== null && t <= now) &&
    values.every((v) => v.slice(0, 10) === nowUtc.slice(0, 10)) &&
    times[0] <= times[2] && times[1] <= times[2];
}
function usable(bytes) {
  return bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= 2_000_000;
}

/**
 * Produce minimized PRIVATE replay metadata only. The human reviewer, not this
 * function, observes visible labelled blank controls and public sponsor linking.
 * No fetching, parser, CSS/JS inspection, auth, signature, clock read, or trust
 * is implied. Pass exact privately held ordinary response bytes, never renderer
 * exports or a signed-in/prefilled session. Do not persist returned hashes publicly.
 */
export function reviewBlankOfficialForm({ policy, formCapture, sponsorCapture, formBytes, sponsorBytes, review, nowUtc } = {}) {
  if (!scopedKeys(policy, POLICY_KEYS)) return hold("unsupported_policy");
  const source = cleanUrl(policy.sponsorPageUrl);
  const form = cleanUrl(policy.formUrl);
  if (!source || !form || source.origin !== form.origin || source.href === form.href ||
      typeof policy.programme !== "string" || !ID.test(policy.programme) || policy.programme.length > 80 ||
      !dateOnly(policy.deadline) || !Number.isInteger(policy.minimumUploads) || policy.minimumUploads < 1 || policy.minimumUploads > 30)
    return hold("unsupported_policy");
  if (!safeTransport(formCapture, form.href) || !safeTransport(sponsorCapture, source.href)) return hold("transport_not_exact");
  if (!scopedKeys(review, REVIEW_KEYS) || !scopedKeys(review.controls, CONTROL_KEYS) ||
      review.role !== "officialBlankForm" || typeof review.reviewerId !== "string" ||
      !ID.test(review.reviewerId) || review.reviewerId.length > 64)
    return hold("unsupported_review");
  if (!freshOrder([formCapture.checkedAtUtc, sponsorCapture.checkedAtUtc, review.reviewedAtUtc], nowUtc))
    return hold("stale_or_future_review");
  if (review.programme !== policy.programme || review.deadline !== policy.deadline ||
      review.officialLinkVerified !== true || review.sameProgrammeAndDeadline !== true)
    return hold("award_scope_not_verified");
  if (review.oneVisibleBlankForm !== true || review.controlsEmpty !== true || review.loginRequired !== false ||
      !Number.isInteger(review.controls.upload) || review.controls.upload < policy.minimumUploads || review.controls.upload > 30 ||
      review.controls.submit !== 1 || !Array.isArray(review.visibleLabelIds) ||
      review.visibleLabelIds.length !== LABEL_IDS.size || new Set(review.visibleLabelIds).size !== LABEL_IDS.size ||
      !review.visibleLabelIds.every((label) => LABEL_IDS.has(label)))
    return hold("blank_visible_intake_not_verified");
  if (!usable(formBytes) || !usable(sponsorBytes) || typeof review.artifactByteSha256 !== "string" ||
      typeof review.sponsorLinkByteSha256 !== "string" || !HEX.test(review.artifactByteSha256) ||
      !HEX.test(review.sponsorLinkByteSha256) || review.artifactByteSha256 === review.sponsorLinkByteSha256 ||
      sha(formBytes) !== review.artifactByteSha256 || sha(sponsorBytes) !== review.sponsorLinkByteSha256)
    return hold("response_bytes_not_bound");
  return {
    role: "officialBlankForm", outcome: "needs_independent_review", publicationEligible: false,
    evidenceScope: "attested_blank_form_only", programme: policy.programme, deadline: policy.deadline,
    reviewedAtUtc: review.reviewedAtUtc, artifactByteSha256: review.artifactByteSha256,
    sponsorLinkByteSha256: review.sponsorLinkByteSha256,
    controls: { upload: review.controls.upload, submit: 1 },
  };
}
