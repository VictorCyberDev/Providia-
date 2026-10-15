import { expect, test } from "@playwright/test";
import { compileLifecycleNotice, compileLifecycleNotices, type LifecycleSignal } from "../../src/lib/retention/lifecycle";

const signal = (patch: Partial<LifecycleSignal> = {}): LifecycleSignal => ({
  kind: "deadline-changed",
  opportunityId: "opp-1",
  programmeName: "Example Scholarship",
  href: "/app/s/example-scholarship-2027",
  observedAt: 100,
  evidenceId: "ev-1",
  detail: "The official deadline moved from 1 March to 15 March.",
  saved: true,
  applicationTracked: false,
  ...patch,
});

test.describe("M10 retention lifecycle compiler", () => {
  test("only saved or application-tracked opportunities can create a lifecycle notice", () => {
    expect(compileLifecycleNotice(signal({ saved: false, applicationTracked: false }))).toBeNull();
    expect(compileLifecycleNotice(signal({ saved: false, applicationTracked: true }))).not.toBeNull();
  });

  test("keeps lifecycle meanings distinct without reusing M7 match semantics", () => {
    expect(compileLifecycleNotice(signal({ kind: "deadline-near" }))?.kind).toBe("deadline");
    expect(compileLifecycleNotice(signal({ kind: "opened" }))).toMatchObject({ kind: "system" });
    expect(compileLifecycleNotice(signal({ kind: "opened" }))?.title).toContain("Applications opened");
    expect(compileLifecycleNotice(signal({ kind: "cycle-reopened" }))).toMatchObject({ kind: "system" });
    expect(compileLifecycleNotice(signal({ kind: "cycle-reopened" }))?.title).toContain("New cycle available");
    expect(compileLifecycleNotice(signal({ kind: "eligibility-changed" }))?.title).toContain("Eligibility information changed");
    expect(compileLifecycleNotice(signal({ kind: "material-change" }))?.title).toContain("Important listing change");
  });

  test("deduplicates the same evidenced change deterministically", () => {
    const notices = compileLifecycleNotices([signal({ observedAt: 100 }), signal({ observedAt: 200 })]);
    expect(notices).toHaveLength(1);
    expect(notices[0]?.at).toBe(200);
  });

  test("different evidence remains independently observable", () => {
    const notices = compileLifecycleNotices([signal({ evidenceId: "ev-1" }), signal({ evidenceId: "ev-2", observedAt: 200 })]);
    expect(notices).toHaveLength(2);
  });

  test("warning listings remain neutral rather than promoted", () => {
    const notice = compileLifecycleNotice(signal({ warning: true, kind: "material-change" }));
    expect(notice?.title).toContain("Saved warning listing");
    expect(notice?.title.toLowerCase()).not.toContain("priority");
    expect(notice?.title.toLowerCase()).not.toContain("best match");
  });

  test("signals without stable identity, evidence, destination or explanatory detail fail closed", () => {
    expect(compileLifecycleNotice(signal({ opportunityId: "" }))).toBeNull();
    expect(compileLifecycleNotice(signal({ href: "" }))).toBeNull();
    expect(compileLifecycleNotice(signal({ evidenceId: "" }))).toBeNull();
    expect(compileLifecycleNotice(signal({ detail: "  " }))).toBeNull();
  });
});
