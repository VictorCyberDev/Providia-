import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { reviewBlankOfficialForm } from "./scholarship-blank-form-review.mjs";

const enc = (s) => new TextEncoder().encode(s);
const sha = (x) => createHash("sha256").update(x).digest("hex");
const evidence = () => {
  const nowUtc = "2026-12-04T10:03:00.000Z";
  const policy = {
    sponsorPageUrl: "https://scholarships.university.edu/degree-support",
    formUrl: "https://scholarships.university.edu/degree-support/intake",
    programme: "degree-completion", deadline: "2027-01-31", minimumUploads: 2,
  };
  const capture = (url, checkedAtUtc) => ({ sourceUrl: url, finalUrl: url, method: "GET",
    httpStatus: 200, contentType: "text/html; charset=utf-8", captureKind: "response-html", checkedAtUtc });
  const formBytes = enc('<form action="/intake"><input type="hidden" name="do-not-export-token" value="dummy-value">' +
    '<label>Enrolment<input type="file"></label><label>Study progress<input type="file"></label><button>Apply</button></form>');
  const sponsorBytes = enc('<a href="/degree-support/intake">Degree Completion, 31 Jan 2027</a>');
  return { nowUtc, policy, formCapture: capture(policy.formUrl, "2026-12-04T10:01:00.000Z"),
    sponsorCapture: capture(policy.sponsorPageUrl, "2026-12-04T10:00:00.000Z"), formBytes, sponsorBytes,
    review: { role: "officialBlankForm", programme: policy.programme, deadline: policy.deadline,
      artifactByteSha256: sha(formBytes), sponsorLinkByteSha256: sha(sponsorBytes), reviewerId: "reviewer-a",
      reviewedAtUtc: "2026-12-04T10:02:00.000Z", officialLinkVerified: true, sameProgrammeAndDeadline: true,
      oneVisibleBlankForm: true, controlsEmpty: true, loginRequired: false, controls: { upload: 2, submit: 1 },
      visibleLabelIds: ["programme", "deadline", "enrollment-proof", "study-progress", "submit"],
    } };
};
test("positive remains expressly non-promotable; only minimized counts and hashes survive", () => {
  const x = reviewBlankOfficialForm(evidence());
  assert.equal(x.outcome, "needs_independent_review");
  assert.equal(x.publicationEligible, false);
  assert.equal(x.evidenceScope, "attested_blank_form_only");
  assert.deepEqual(x.controls, { upload: 2, submit: 1 });
  for (const s of ["do-not-export-token", "dummy-value", "reviewer-a", "<form", "study-progress", "opens"])
    assert.equal(JSON.stringify(x).includes(s), false);
});
for (const [title, mutate, reason] of [
  ["off-origin redirect", (x) => x.formCapture.finalUrl = "https://other.university.edu/redirect", "transport_not_exact"],
  ["same-origin redirect to generic application", (x) => x.formCapture.finalUrl = "https://scholarships.university.edu/apply", "transport_not_exact"],
  ["post is never evidence", (x) => x.formCapture.method = "POST", "transport_not_exact"],
  ["HTML-looking renderer output", (x) => x.formCapture.captureKind = "renderer-dom-html", "transport_not_exact"],
  ["forbidden response", (x) => x.formCapture.httpStatus = 403, "transport_not_exact"],
  ["HTTP prefix MIME spoof", (x) => x.formCapture.contentType = "text/html-json", "transport_not_exact"],
  ["stateful URL", (x) => x.policy.formUrl += "?sid=private", "unsupported_policy"],
  ["cross-origin sponsor policy", (x) => x.policy.sponsorPageUrl = "https://other.university.edu/terms", "unsupported_policy"],
  ["impossible cutoff", (x) => x.policy.deadline = "2027-02-29", "unsupported_policy"],
  ["generic related programme", (x) => x.review.programme = "doctoral", "award_scope_not_verified"],
  ["alternate term", (x) => x.review.deadline = "2027-01-30", "award_scope_not_verified"],
  ["no verified sponsor link", (x) => x.review.officialLinkVerified = false, "award_scope_not_verified"],
  ["mismatched deadline/form scope", (x) => x.review.sameProgrammeAndDeadline = false, "award_scope_not_verified"],
  ["hidden-only deadline", (x) => x.review.visibleLabelIds = x.review.visibleLabelIds.filter((v) => v !== "deadline"), "blank_visible_intake_not_verified"],
  ["duplicate form", (x) => x.review.oneVisibleBlankForm = false, "blank_visible_intake_not_verified"],
  ["contains previously entered values", (x) => x.review.controlsEmpty = false, "blank_visible_intake_not_verified"],
  ["login wall", (x) => x.review.loginRequired = true, "blank_visible_intake_not_verified"],
  ["insufficient upload controls", (x) => x.review.controls.upload = 1, "blank_visible_intake_not_verified"],
  ["no visible submit", (x) => x.review.controls.submit = 0, "blank_visible_intake_not_verified"],
  ["unknown proof field", (x) => x.review.openingDate = "2026-12-01", "unsupported_review"],
  ["raw form fields in attestation refused", (x) => x.review.controls.value = "private", "unsupported_review"],
  ["wrong intake bytes", (x) => x.formBytes = enc("other blank document"), "response_bytes_not_bound"],
  ["wrong sponsor bytes", (x) => x.sponsorBytes = enc("other terms"), "response_bytes_not_bound"],
  ["binder cannot reuse same bytes for both roles", (x) => { x.sponsorBytes = x.formBytes; x.review.sponsorLinkByteSha256 = x.review.artifactByteSha256; }, "response_bytes_not_bound"],
  ["capture yesterday", (x) => x.formCapture.checkedAtUtc = "2026-12-03T23:59:59.999Z", "stale_or_future_review"],
  ["review precedes sponsor capture", (x) => x.sponsorCapture.checkedAtUtc = "2026-12-04T10:02:01.000Z", "stale_or_future_review"],
  ["review in future", (x) => x.review.reviewedAtUtc = "2026-12-04T10:03:00.001Z", "stale_or_future_review"],
]) test(title, () => {
  const x = evidence(); mutate(x);
  assert.deepEqual(reviewBlankOfficialForm(x), { role: "officialBlankForm", outcome: "hold", reason, publicationEligible: false });
});
