import { expect, test } from "@playwright/test";
import { applicationReadiness, nextBestAction, type ActiveApplication } from "../../src/domain/actions/nba";
import { resolveRequirements } from "../../src/domain/requirements/resolver";
import type { EvidenceRecord, ResolveInput } from "../../src/domain/requirements/types";
import { app, ctxOf, opp, STUDENTS } from "./context-fixture";

const resolve = (over: Partial<ResolveInput> & { docs?: EvidenceRecord[] } = {}) =>
  resolveRequirements({ userContext: over.userContext ?? ctxOf({ ...STUDENTS.usUg, cgpa: null }), opportunity: over.opportunity ?? opp(), application: "application" in over ? over.application : app(), evidence: { documents: over.docs ?? [], ...(over.evidence ?? {}) } });
const byType = (rs: ReturnType<typeof resolve>, t: string) => rs.find((r) => r.requirement.type === t)!;

test.describe("action resolver: requirement -> localised workflow route", () => {
  test("missing GPA -> the GPA flow, never a 'go find the tool' instruction", () => {
    const rs = resolve({ opportunity: opp({ minCgpa: { value: 3, scale: 4 }, requirements: [] }) });
    const a = byType(rs, "academic_result").action!;
    expect(a).toMatchObject({ capability: "gpa", title: "Add your GPA" });
    expect(a.explanation).toMatch(/Commonwealth Scholarship has an academic requirement/);
    expect(a.route).toBe("/app/tools/cgpa?for=commonwealth-2026&app=app1");
  });
  test("missing transcript -> the Transcript Assistant for this application", () => {
    const a = byType(resolve(), "academic_transcript").action!;
    expect(a.capability).toBe("transcript");
    expect(a.route).toBe("/app/applications/app1/transcript");
  });
  test("without an application the transcript step still has a real route", () => {
    const a = byType(resolve({ application: null }), "academic_transcript").action!;
    expect(a.route).toBe("/app/vault?add=transcript&for=commonwealth-2026");
  });
  test("missing CV -> CV builder; missing statement -> writing flow; recommendation -> letters", () => {
    const rs = resolve();
    expect(byType(rs, "cv").action).toMatchObject({ capability: "cv", route: "/app/tools/cv?for=commonwealth-2026" });
    expect(byType(rs, "personal_statement").action).toMatchObject({ capability: "statement", route: "/app/applications/app1/statement" });
    expect(byType(rs, "recommendation").action).toMatchObject({ capability: "recommendation", route: "/app/letters?for=commonwealth-2026" });
  });
  test("recommendations count against the number the scholarship asks for", () => {
    const one = byType(resolve({ application: app({ letterIds: ["l1"] }) }), "recommendation");
    expect(one.status).toBe("incomplete");
    expect(one.reason).toBe("1 of 2 recommendation requests are ready.");
    expect(byType(resolve({ application: app({ letterIds: ["l1", "l2"] }) }), "recommendation").status).toBe("satisfied");
  });
  test("satisfied requirements produce no action", () => {
    const rs = resolve({ docs: [{ id: "c", type: "cv" }] });
    expect(byType(rs, "cv")).toMatchObject({ status: "satisfied", action: null, route: null });
  });
  test("blocked actions explain why and are never blocking themselves", () => {
    const rs = resolve({ opportunity: opp({ transcriptPolicy: { mode: "copy_accepted", translationRequired: true } }) });
    const a = byType(rs, "translation").action!;
    expect(a.title).toBe("You cannot complete this step yet");
    expect(a.explanation).toMatch(/First complete: academic transcript/);
    expect(a.blocking).toBe(false);
  });
  test("a copy whose acceptability is unknown is never 'ready': the action is to check the official page", () => {
    const r = byType(resolve({ docs: [{ id: "t", type: "transcript" }] }), "academic_transcript");
    expect(r.status).toBe("needs_verification");
    expect(r.action).toMatchObject({ title: "Check the official page", external: true, route: "https://example.org/apply", capability: "official_site", blocking: false });
  });
  test("action titles use stable nouns, never a lower-cased free-form label", () => {
    const o = opp({ requirements: [{ doc: "admission-letter", label: "Offer for an Auckland master's by 20 October 2026", status: "confirmed" }], statementPrompt: undefined });
    expect(byType(resolve({ opportunity: o }), "admission_offer").action?.title).toBe("Add your admission offer");
    const odd = opp({ requirements: [{ doc: "portfolio-x", label: "Letter from the Dean of UCT", status: "confirmed" }], statementPrompt: undefined });
    expect(byType(resolve({ opportunity: odd }), "other").action?.title).toBe("Add: Letter from the Dean of UCT");
  });
  test("applying on the funder's site is explicit about leaving Providia", () => {
    const rs = resolve();
    expect(rs.every((r) => r.action?.external !== true || r.action.route.startsWith("http"))).toBe(true);
  });
});

test.describe("readiness updates as requirements complete", () => {
  test("3 of 5 style progress moves when a document is added", () => {
    const before = applicationReadiness(resolve());
    const after = applicationReadiness(resolve({ docs: [{ id: "c", type: "cv" }] }));
    expect(after.ready).toBe(before.ready + 1);
    expect(after.pct).toBeGreaterThan(before.pct);
    expect(after.total).toBe(before.total);
  });
  test("visa-stage items are not counted", () => {
    const r = applicationReadiness(resolve({ opportunity: opp({ country: "CA" }) }));
    expect(r.total).toBe(applicationReadiness(resolve({ opportunity: opp({ country: "XX" }) })).total + 1); // + English (conditional), not funds
  });
});

const active = (over: Partial<ActiveApplication> = {}, resolved = resolve()): ActiveApplication => ({ appId: "app1", oppId: "commonwealth-2026", title: "Commonwealth Scholarship", daysLeft: 12, resolved, officialUrl: "https://example.org/apply", ...over });
const base = (ctx = ctxOf(STUDENTS.usUg)) => ({ context: ctx, applications: [] as ActiveApplication[], saved: [] as Array<{ oppId: string; title: string; daysLeft: number }> });

test.describe("next best action", () => {
  test("a new user with no basics is asked for the three basics, not shown a feature list", () => {
    const n = nextBestAction({ ...base(ctxOf({})) });
    expect(n).toMatchObject({ kind: "complete_profile", route: "/onboarding" });
  });
  test("new user with a match -> review the strongest match", () => {
    expect(nextBestAction({ ...base(), strongestMatch: { oppId: "x", title: "Fulbright", pct: 91 } })).toMatchObject({ kind: "review_match", route: "/app/s/x", title: "Review your strongest match" });
  });
  test("saved user -> continue the scholarship you saved, soonest deadline first", () => {
    const n = nextBestAction({ ...base(), saved: [{ oppId: "late", title: "Late", daysLeft: 40 }, { oppId: "soon", title: "Soon", daysLeft: 9 }] });
    expect(n).toMatchObject({ kind: "continue_saved", route: "/app/s/soon", title: "Continue the scholarship you saved" });
    expect(n.explanation).toMatch(/closes in 9 days/);
  });
  test("applicant -> the most valuable open requirement; GPA that decides eligibility goes before slower-but-optional work", () => {
    const resolved = resolve({ opportunity: opp({ minCgpa: { value: 3, scale: 4 } }) });
    const n = nextBestAction({ ...base(), applications: [active({}, resolved)] });
    expect(n.kind).toBe("requirement");
    expect(n.action?.capability).toBe("gpa");
    expect(n.reasons).toContain("blocking");
  });
  test("next action changes after the requirement completes", () => {
    const o = opp({ minCgpa: { value: 3, scale: 4 } });
    const noGpa = nextBestAction({ ...base(), applications: [active({}, resolve({ opportunity: o }))] });
    const withGpa = nextBestAction({ ...base(), applications: [active({}, resolve({ opportunity: o, userContext: ctxOf(STUDENTS.usUg) }))] });
    expect(noGpa.action?.capability).toBe("gpa");
    expect(withGpa.action?.capability).not.toBe("gpa");
    expect(withGpa.action?.capability).toBe("transcript"); // slow to issue: before statement/CV
    expect(withGpa.explanation).toMatch(/Commonwealth Scholarship closes in 12 days/);
  });
  test("deadline pressure is called out", () => {
    const n = nextBestAction({ ...base(), applications: [active({ daysLeft: 3 })] });
    expect(n.urgent).toBe(true);
    expect(n.reasons).toContain("deadline_close");
  });
  test("the nearest deadline wins between two applications", () => {
    const n = nextBestAction({ ...base(), applications: [active({ appId: "far", daysLeft: 50, title: "Far" }), active({ appId: "near", daysLeft: 6, title: "Near" })] });
    expect(n.applicationId).toBe("near");
  });
  test("waiting on a school is not 'nothing to do'", () => {
    const o = opp({ requirements: [{ doc: "transcript", label: "Academic transcript", status: "confirmed" }], statementPrompt: undefined, transcriptPolicy: { mode: "official_required", directDelivery: true } });
    const resolved = resolve({ opportunity: o, application: app({ checklist: { "transcript:requested": true } }) });
    const withoutRules = resolved.filter((r) => r.requirement.layer === "opportunity");
    const n = nextBestAction({ ...base(), applications: [active({}, withoutRules)] });
    expect(n.kind).toBe("waiting");
    expect(n.explanation).toMatch(/on its way/);
  });
  test("everything ready -> continue on the official site, and Providia does not pretend to submit", () => {
    const all = resolve({ opportunity: opp({ transcriptPolicy: { mode: "copy_accepted" } }), docs: [{ id: "t", type: "transcript" }, { id: "c", type: "cv" }], application: app({ letterIds: ["a", "b"], statement: { text: "x", savedAt: 1 } }) });
    const n = nextBestAction({ ...base(), applications: [active({}, all.filter((r) => r.requirement.layer === "opportunity"))] });
    expect(n).toMatchObject({ kind: "ready_to_apply", external: true, route: "https://example.org/apply", title: "Continue on the official scholarship website" });
    expect(n.explanation).toMatch(/You apply on the funder's own site/);
  });
  test("submitted -> similar opportunities", () => {
    const n = nextBestAction({ ...base(), applications: [active({ submitted: true })], similarCount: 2 });
    expect(n).toMatchObject({ kind: "submitted", title: "Application submitted" });
    expect(n.explanation).toBe("2 similar opportunities were found for you.");
  });
  test("nothing to go on -> browse with a next action, never an empty screen", () => {
    expect(nextBestAction({ ...base() })).toMatchObject({ kind: "browse", route: "/app/explore" });
  });
  test("country scenarios: no WAEC/JAMB asked of the US student; Nigeria student sees national exam", () => {
    const o = opp({ requirements: [], statementPrompt: undefined, country: "XX" });
    const ng = resolve({ opportunity: o, userContext: ctxOf(STUDENTS.nigerianUg) }).map((r) => r.requirement.type);
    const us = resolve({ opportunity: o, userContext: ctxOf(STUDENTS.usUg) }).map((r) => r.requirement.type);
    expect(ng).toContain("national_exam");
    expect(us).not.toContain("national_exam");
  });
});
