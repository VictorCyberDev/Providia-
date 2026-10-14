import { expect, test } from "@playwright/test";
import { buildApplicationOsPlan, type ApplicationOsRequirement } from "../../src/lib/intel/application-os";

const req = (patch: Partial<ApplicationOsRequirement> = {}): ApplicationOsRequirement => ({
  key: "transcript",
  label: "Transcript",
  done: false,
  kind: "vault",
  verify: false,
  verified: false,
  ...patch,
});

const base = {
  status: "in-progress" as const,
  portalReviewed: false,
  finalReviewed: false,
  daysLeft: 30,
};

test.describe("M9 Application OS", () => {
  test("missing requirements take precedence over review and submission", () => {
    const plan = buildApplicationOsPlan({ ...base, requirements: [req()] });
    expect(plan.stage).toBe("prepare");
    expect(plan.next.kind).toBe("requirement");
    expect(plan.next.label).toContain("Transcript");
  });

  test("prioritizes official verification, then recommendation lead time", () => {
    const plan = buildApplicationOsPlan({
      ...base,
      requirements: [
        req({ key: "statement", label: "Statement", kind: "statement" }),
        req({ key: "recommendation", label: "Recommendation", kind: "letter" }),
        req({ key: "eligibility", label: "Eligibility rule", kind: "other", verify: true, verified: false }),
      ],
    });
    expect(plan.next.label).toBe("Verify Eligibility rule");

    const withoutVerify = buildApplicationOsPlan({
      ...base,
      requirements: [
        req({ key: "statement", label: "Statement", kind: "statement" }),
        req({ key: "recommendation", label: "Recommendation", kind: "letter" }),
      ],
    });
    expect(withoutVerify.next.label).toBe("Finish Recommendation");
  });

  test("requires portal review and final review before submission", () => {
    const ready = [req({ done: true })];
    const portal = buildApplicationOsPlan({ ...base, requirements: ready });
    expect(portal.next.kind).toBe("portal-review");

    const final = buildApplicationOsPlan({ ...base, requirements: ready, portalReviewed: true });
    expect(final.next.kind).toBe("final-review");

    const submit = buildApplicationOsPlan({ ...base, requirements: ready, portalReviewed: true, finalReviewed: true });
    expect(submit.stage).toBe("submit");
    expect(submit.next.kind).toBe("submit");
  });

  test("submitted applications are never told to submit again", () => {
    const plan = buildApplicationOsPlan({ ...base, status: "submitted", requirements: [req()] });
    expect(plan.stage).toBe("complete");
    expect(plan.next.kind).toBe("track");
  });

  test("passed deadlines fail closed into an official-page check", () => {
    const plan = buildApplicationOsPlan({ ...base, daysLeft: -1, requirements: [req({ done: true })] });
    expect(plan.next.kind).toBe("deadline-check");
    expect(plan.next.detail.toLowerCase()).not.toContain("submit now");
  });
});
