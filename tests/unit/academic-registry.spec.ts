import { expect, test } from "@playwright/test";
import { academicSystemFor, coveredCountries, localDocumentLabel } from "../../src/domain/academic/registry";
import { degreeClassAtLeast, displayLabel, gradeAtLeast, makeAcademicResult, meetsMinimum } from "../../src/domain/academic/result";
import { resultExperience, resultPrompt } from "../../src/domain/academic/terms";
import { onboardingPlan } from "../../src/data/matrix";

test.describe("academic system registry", () => {
  test("each country uses its own words: never CGPA everywhere", () => {
    expect(resultExperience("NG", "undergraduate").term).toBe("CGPA");
    expect(resultExperience("US", "undergraduate").term).toBe("GPA");
    expect(resultExperience("GB", "postgraduate").term).toBe("Degree classification");
    expect(resultExperience("IN", "secondary").term).toBe("Marks (%)");
    expect(resultExperience("DE", "postgraduate").term).toBe("Final grade");
    expect(resultExperience("AU", "undergraduate").term).toBe("GPA or WAM");
  });
  test("national exams are country-specific: WAEC/JAMB for Nigeria only", () => {
    expect(academicSystemFor("NG", "undergraduate").level.nationalExams.join()).toMatch(/WAEC/);
    expect(academicSystemFor("NG", "undergraduate").level.nationalExams.join()).toMatch(/JAMB/);
    expect(academicSystemFor("US", "undergraduate").level.nationalExams.join()).not.toMatch(/WAEC|JAMB/);
    expect(academicSystemFor("NG", "postgraduate").level.nationalExams).toEqual([]);
  });
  test("the calculator is offered only where grade points make sense", () => {
    expect(resultExperience("NG", "undergraduate")).toMatchObject({ calculator: true, defaultScale: 5 });
    expect(resultExperience("US", "undergraduate")).toMatchObject({ calculator: true, defaultScale: 4 });
    expect(resultExperience("GB", "postgraduate").calculator).toBe(false);
    expect(resultExperience("DE", "postgraduate")).toMatchObject({ calculator: false, lowerIsBetter: true });
    expect(resultExperience("IN", "secondary").calculator).toBe(false);
  });
  test("unknown country falls back safely and says so", () => {
    const g = academicSystemFor("ZZ", "undergraduate");
    expect(g.coverage).toBe("generic");
    expect(g.certainty).toBe("check");
    expect(g.level.nationalExams).toEqual([]);
    expect(() => academicSystemFor(null, "")).not.toThrow();
    expect(academicSystemFor(undefined, undefined).coverage).toBe("generic");
  });
  test("document terminology localises while the semantic id stays stable", () => {
    expect(localDocumentLabel("academic_result", "NG")).toBe("WAEC / NECO result");
    expect(localDocumentLabel("academic_result", "GH")).toBe("WASSCE result");
    expect(localDocumentLabel("academic_result", "KE")).toBe("KCSE result slip");
    expect(localDocumentLabel("academic_result", "IN")).toBe("Class XII marksheet");
    expect(localDocumentLabel("academic_result", "GB")).toBe("A-level results");
    expect(localDocumentLabel("academic_result", "US")).toBe("High school transcript");
    expect(localDocumentLabel("academic_result", "AU")).toBe("ATAR / school results");
    expect(localDocumentLabel("academic_result", "ZZ")).toBe("School-leaving results");
  });
  test("the registry agrees with the legacy matrix on exams and scales for every covered country (shadow comparison)", () => {
    const mismatches: string[] = [];
    for (const c of coveredCountries()) {
      for (const level of ["secondary", "undergraduate", "postgraduate"] as const) {
        const legacy = onboardingPlan(c, level);
        const sys = academicSystemFor(c, level).level;
        const legacyCgpa = legacy.find((s) => s.kind === "cgpa");
        if (legacyCgpa?.scale && sys.scales.length && !sys.scales.includes(legacyCgpa.scale)) mismatches.push(`${c}/${level}: legacy scale ${legacyCgpa.scale} not in registry ${sys.scales}`);
        const legacyHasJamb = legacy.some((s) => s.id === "jamb");
        const regHasJamb = sys.nationalExams.some((e) => /JAMB/.test(e));
        if (legacyHasJamb !== regHasJamb) mismatches.push(`${c}/${level}: JAMB legacy=${legacyHasJamb} registry=${regHasJamb}`);
      }
    }
    expect(mismatches).toEqual([]);
  });
});

test.describe("academic results: store what the institution reports", () => {
  test("5.0 CGPA", () => {
    const r = makeAcademicResult({ system: "cgpa", rawValue: 4.2, rawScale: 5 });
    expect(r.ok && r.result.displayLabel).toBe("CGPA 4.2 / 5");
  });
  test("4.0 GPA", () => {
    const r = makeAcademicResult({ system: "gpa", rawValue: 3.4, rawScale: 4 });
    expect(r.ok && r.result.displayLabel).toBe("GPA 3.4 / 4");
  });
  test("percentage", () => {
    const r = makeAcademicResult({ system: "percentage", rawValue: 78.5 });
    expect(r.ok && r.result).toMatchObject({ displayLabel: "78.5%", rawScale: 100 });
  });
  test("7-point GPA (Australia)", () => {
    const r = makeAcademicResult({ system: "gpa", rawValue: 5.8, rawScale: 7 });
    expect(r.ok && r.result.displayLabel).toBe("GPA 5.8 / 7");
  });
  test("degree class", () => {
    const r = makeAcademicResult({ system: "degree_class", classLabel: "upper second" });
    expect(r.ok && r.result).toMatchObject({ classLabel: "2:1", displayLabel: "2:1 degree" });
    expect(makeAcademicResult({ system: "degree_class", classLabel: "banana" }).ok).toBe(false);
  });
  test("German grade keeps 1.0-best and is never converted to a 4.0 GPA", () => {
    const r = makeAcademicResult({ system: "abitur", rawValue: 1.7 });
    expect(r.ok && r.result.displayLabel).toBe("Abitur 1.7 (1.0 is best)");
    expect(makeAcademicResult({ system: "abitur", rawValue: 0.5 }).ok).toBe(false);
    expect(gradeAtLeast(1.7, 2.0, true)).toBe(true);
    expect(gradeAtLeast(2.7, 2.0, true)).toBe(false);
  });
  test("impossible values are rejected, not clamped", () => {
    expect(makeAcademicResult({ system: "cgpa", rawValue: 6.1, rawScale: 5 }).ok).toBe(false);
    expect(makeAcademicResult({ system: "gpa", rawValue: 3.4 }).ok).toBe(false);
    expect(makeAcademicResult({ system: "percentage", rawValue: 120 }).ok).toBe(false);
    expect(makeAcademicResult({ system: "gpa", rawValue: Number.NaN, rawScale: 4 }).ok).toBe(false);
  });
  test("minimums compare like with like only; otherwise 'cannot compare', never a silent conversion", () => {
    const ng = makeAcademicResult({ system: "cgpa", rawValue: 4.2, rawScale: 5 });
    if (!ng.ok) throw new Error("fixture");
    expect(meetsMinimum(ng.result, { value: 3.5, scale: 5 })).toBe("meets");
    expect(meetsMinimum(ng.result, { value: 4.5, scale: 5 })).toBe("below");
    expect(meetsMinimum(ng.result, { value: 3.0, scale: 4 })).toBe("cannot_compare");
    expect(meetsMinimum(undefined, { value: 3.0, scale: 4 })).toBe("cannot_compare");
  });
  test("degree classes order correctly", () => {
    expect(degreeClassAtLeast("First", "2:1")).toBe(true);
    expect(degreeClassAtLeast("2:2", "2:1")).toBe(false);
    expect(degreeClassAtLeast("???", "2:1")).toBeNull();
  });
  test("display label never invents a conversion", () => {
    expect(displayLabel({ system: "gpa", rawValue: 3.4, rawScale: 4 })).not.toMatch(/5\.0|converted/i);
  });
  test("contextual prompt names the opportunity and the local term", () => {
    expect(resultPrompt("US", "undergraduate", "Fulbright").title).toBe("Add your GPA");
    expect(resultPrompt("NG", "undergraduate", "Fulbright").explanation).toMatch(/Fulbright.*CGPA/);
    expect(resultPrompt("DE", "postgraduate").title).toBe("Add your Final grade");
  });
});
