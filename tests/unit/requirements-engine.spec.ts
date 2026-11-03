import { expect, test } from "@playwright/test";
import { collectRequirements, resolveRequirements, whyWeAsk } from "../../src/domain/requirements/resolver";
import { destinationRules, educationCountryRules } from "../../src/domain/requirements/rules";
import { RESOLVER_VERSION, RULE_VERSION, type RequirementDefinition } from "../../src/domain/requirements/types";
import { app, ctxOf, opp, STUDENTS } from "./context-fixture";

const find = (rs: ReturnType<typeof resolveRequirements>, type: string) => rs.find((r) => r.requirement.type === type);

test.describe("precedence", () => {
  test("a country default never overrides an explicit scholarship requirement", () => {
    // Nigeria rule would say WAEC/JAMB "likely"; the scholarship states its own national-exam line as confirmed.
    const o = opp({ requirements: [{ doc: "waec", label: "WAEC result with five credits", status: "confirmed" }] });
    const defs = collectRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: o, evidence: { documents: [] } });
    const exams = defs.filter((d) => d.type === "national_exam");
    expect(exams).toHaveLength(1);
    expect(exams[0]).toMatchObject({ layer: "opportunity", certainty: "confirmed", label: "WAEC result with five credits" });
  });
  test("a verified structured requirement from ingestion beats the legacy list", () => {
    const structured: RequirementDefinition = { id: "req:academic_transcript", type: "academic_transcript", label: "Official transcript", certainty: "confirmed", required: true, layer: "opportunity", scope: "scholarship", transcript: { mode: "official_required", directDelivery: true } };
    const defs = collectRequirements({ userContext: ctxOf(STUDENTS.ukGraduate), opportunity: opp({ structuredRequirements: [structured] }), evidence: { documents: [] } });
    const t = defs.filter((d) => d.type === "academic_transcript");
    expect(t).toHaveLength(1);
    expect(t[0]!.transcript).toMatchObject({ mode: "official_required", directDelivery: true });
  });
  test("an institution-specific rule outranks destination and country rules", () => {
    const inst: RequirementDefinition = { id: "inst:english", type: "english_language", label: "University English test (IELTS 6.5)", certainty: "confirmed", required: true, layer: "institution", scope: "scholarship" };
    const defs = collectRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: opp({ requirements: [], institutionRequirements: [inst] }), evidence: { documents: [] } });
    expect(defs.filter((d) => d.type === "english_language")).toEqual([inst]);
  });
  test("destination rule applies when the scholarship is silent", () => {
    const defs = collectRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: opp({ requirements: [], statementPrompt: undefined }), evidence: { documents: [] } });
    const eng = defs.find((d) => d.type === "english_language");
    expect(eng).toMatchObject({ layer: "destination", certainty: "conditional" });
  });
  test("country rules are 'likely', never 'confirmed'", () => {
    for (const c of ["NG", "GH", "KE", "ZA", "IN", "GB", "US", "CA", "DE", "AU", "CN"]) {
      for (const r of [...educationCountryRules(c, "undergraduate"), ...destinationRules(c)]) expect(r.certainty).not.toBe("confirmed");
    }
  });
  test("Nigeria asks for WAEC/JAMB; the US does not", () => {
    const ng = collectRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: opp({ requirements: [], statementPrompt: undefined, country: "XX" }), evidence: { documents: [] } });
    const us = collectRequirements({ userContext: ctxOf(STUDENTS.usUg), opportunity: opp({ requirements: [], statementPrompt: undefined, country: "XX" }), evidence: { documents: [] } });
    expect(ng.find((d) => d.type === "national_exam")?.label).toMatch(/WAEC/);
    expect(us.find((d) => d.type === "national_exam")).toBeUndefined();
  });
});

test.describe("scope: scholarship vs visa", () => {
  test("visa-stage items are not presented as scholarship requirements", () => {
    const rs = resolveRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: opp({ country: "CA" }), evidence: { documents: [] } });
    const funds = find(rs, "proof_of_funds");
    expect(funds?.requirement.scope).toBe("visa");
    expect(funds?.status).toBe("not_applicable");
    expect(funds?.action).toBeNull();
  });
});

test.describe("fallback and uncertainty", () => {
  test("an unknown country never crashes and gets the generic transcript guidance", () => {
    const ctx = ctxOf({ country: "ZZ", countrySource: "manual", level: "undergraduate", course: "Art" });
    const rs = resolveRequirements({ userContext: ctx, opportunity: opp({ requirements: [], statementPrompt: undefined, country: "XX" }), evidence: { documents: [] } });
    const t = find(rs, "academic_transcript");
    expect(t).toBeDefined();
    expect(t!.certainty).toBe("likely");
    expect(t!.status).toBe("missing");
  });
  test("a 'verify' line from the opportunity stays 'likely' and says to check the official page", () => {
    const o = opp({ requirements: [{ doc: "english-test", label: "English test result", status: "verify" }] });
    const r = find(resolveRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: o, evidence: { documents: [] } }), "english_language")!;
    expect(r.certainty).toBe("likely");
    expect(r.requirement.reason).toMatch(/official page/i);
    expect(whyWeAsk(r).hedge).toBe(true);
  });
  test("provenance: a confirmed requirement points to the official source", () => {
    const r = find(resolveRequirements({ userContext: ctxOf(STUDENTS.nigerianUg), opportunity: opp(), evidence: { documents: [] } }), "cv")!;
    expect(whyWeAsk(r)).toMatchObject({ text: "Required by the official scholarship page.", sourceUrl: "https://example.org/apply", hedge: false });
  });
  test("every resolved requirement carries resolver and rule versions so it can be recomputed", () => {
    for (const r of resolveRequirements({ userContext: ctxOf(STUDENTS.usUg), opportunity: opp(), evidence: { documents: [] } })) {
      expect(r.versions).toMatchObject({ resolver: RESOLVER_VERSION, rules: RULE_VERSION });
    }
  });
});

test.describe("academic result requirement", () => {
  const withMin = (n: number, scale: number) => opp({ minCgpa: { value: n, scale }, requirements: [] });
  test("missing result -> missing with GPA action in the student's vocabulary", () => {
    const r = find(resolveRequirements({ userContext: ctxOf({ ...STUDENTS.usUg, cgpa: null }), opportunity: withMin(3.0, 4), evidence: { documents: [] } }), "academic_result")!;
    expect(r.status).toBe("missing");
    expect(r.action?.title).toBe("Add your GPA");
    expect(r.action?.capability).toBe("gpa");
    expect(r.route).toMatch(/^\/app\/tools\/cgpa\?for=commonwealth-2026/);
    expect(r.action?.blocking).toBe(true);
  });
  test("Nigeria says CGPA", () => {
    const r = find(resolveRequirements({ userContext: ctxOf({ ...STUDENTS.nigerianUg, cgpa: null }), opportunity: withMin(3.5, 5), evidence: { documents: [] } }), "academic_result")!;
    expect(r.action?.title).toBe("Add your CGPA");
  });
  test("meets / below / different scale", () => {
    const run = (p: typeof STUDENTS.nigerianUg, min: ReturnType<typeof withMin>) => find(resolveRequirements({ userContext: ctxOf(p), opportunity: min, evidence: { documents: [] } }), "academic_result")!;
    expect(run(STUDENTS.nigerianUg, withMin(3.5, 5))).toMatchObject({ status: "satisfied", outcome: "meets" });
    expect(run(STUDENTS.nigerianUg, withMin(4.5, 5))).toMatchObject({ status: "satisfied", outcome: "below" });
    expect(run(STUDENTS.nigerianUg, withMin(3.0, 4))).toMatchObject({ status: "needs_verification", outcome: "cannot_compare" });
  });
});

test.describe("transcript scenarios", () => {
  const T = (policy: NonNullable<ReturnType<typeof opp>["transcriptPolicy"]>) => opp({ requirements: [{ doc: "transcript", label: "Academic transcript", status: "confirmed" }], transcriptPolicy: policy, statementPrompt: undefined, country: "XX" });
  const run = (o: ReturnType<typeof opp>, docs: Array<{ id: string; type: string; officialStatus?: "user_copy" | "institution_issued" | "official_delivery_completed" }> = [], a = app()) =>
    find(resolveRequirements({ userContext: ctxOf(STUDENTS.ukGraduate), opportunity: o, application: a, evidence: { documents: docs } }), "academic_transcript")!;

  test("official + direct delivery: an uploaded copy is NOT enough", () => {
    const r = run(T({ mode: "official_required", directDelivery: true }), [{ id: "d1", type: "transcript", officialStatus: "user_copy" }]);
    expect(r.status).toBe("missing");
    expect(r.reason).toMatch(/directly/);
    expect(r.reason).toMatch(/not enough/);
    expect(r.action?.title).toBe("Get your official transcript");
  });
  test("direct delivery: requested -> waiting; delivered -> satisfied", () => {
    expect(run(T({ mode: "official_required", directDelivery: true }), [], app({ checklist: { "transcript:requested": true } })).status).toBe("waiting_external");
    expect(run(T({ mode: "official_required", directDelivery: true }), [], app({ checklist: { "transcript:delivered": true } })).status).toBe("satisfied");
  });
  test("official required (no direct delivery): own copy needs verification, institution-issued satisfies", () => {
    expect(run(T({ mode: "official_required" }), [{ id: "d1", type: "transcript", officialStatus: "user_copy" }]).status).toBe("needs_verification");
    expect(run(T({ mode: "official_required" }), [{ id: "d1", type: "transcript", officialStatus: "institution_issued" }]).status).toBe("satisfied");
  });
  test("a copy is accepted: upload satisfies", () => {
    expect(run(T({ mode: "copy_accepted" }), [{ id: "d1", type: "transcript" }]).status).toBe("satisfied");
    expect(run(T({ mode: "copy_accepted" })).status).toBe("missing");
  });
  test("translation required becomes a separate dependent step, blocked until the transcript exists", () => {
    const rs = resolveRequirements({ userContext: ctxOf(STUDENTS.ukGraduate), opportunity: T({ mode: "copy_accepted", translationRequired: true }), application: app(), evidence: { documents: [] } });
    const tr = find(rs, "translation")!;
    expect(tr.status).toBe("blocked");
    expect(tr.reason).toMatch(/cannot complete this step yet/i);
    expect(tr.reason).toMatch(/academic transcript/i);
    const done = resolveRequirements({ userContext: ctxOf(STUDENTS.ukGraduate), opportunity: T({ mode: "copy_accepted", translationRequired: true }), application: app(), evidence: { documents: [{ id: "d", type: "transcript" }] } });
    expect(find(done, "translation")!.status).toBe("missing");
  });
  test("credential evaluation is distinct from the transcript and from GPA conversion", () => {
    const rs = resolveRequirements({ userContext: ctxOf(STUDENTS.ukGraduate), opportunity: T({ mode: "copy_accepted", credentialEvaluationRequired: true }), application: app(), evidence: { documents: [] } });
    const ce = find(rs, "credential_evaluation")!;
    expect(ce.requirement.type).not.toBe("academic_transcript");
    expect(ce.requirement.dependencies).toEqual(["req:academic_transcript"]);
    expect(ce.status).toBe("blocked");
  });
  test("unknown policy: copy is not called 'official'", () => {
    const r = run(T({ mode: "unknown" }), [{ id: "d", type: "transcript", officialStatus: "user_copy" }]);
    expect(r.reason).toMatch(/Check the official page/);
    expect(r.requirement.label).toBe("Academic transcript");
  });
});
