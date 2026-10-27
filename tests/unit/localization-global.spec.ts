import { expect, test } from "@playwright/test";
import { deriveEducationQuestions, systemsAvailableForStudyCountry } from "../../src/domain/localization/education";
import { WORLDWIDE_CONTEXT } from "../../src/domain/localization/model";
import { directionForLocale, formatOriginalAndApproximate } from "../../src/lib/i18n";
import { onboardingPlan } from "../../src/data/matrix";

test("anonymous default is worldwide and contains no inferred identity", () => {
  expect(WORLDWIDE_CONTEXT.person.citizenships).toEqual([]);
  expect(WORLDWIDE_CONTEXT.person.legalResidences).toEqual([]);
  expect(WORLDWIDE_CONTEXT.education.systemId).toBeUndefined();
});

test("India can choose CBSE or IB without forcing JEE", () => {
  const systems = systemsAvailableForStudyCountry("IN").map((system) => system.id);
  expect(systems).toContain("india-cbse");
  expect(systems).toContain("international-baccalaureate");
  const questions = deriveEducationQuestions(
    { systemId: "international-baccalaureate", qualificationId: "ib-diploma", exams: [] },
    { acceptedQualificationIds: ["ib-diploma"] },
  );
  expect(questions.some((question) => question.key.includes("jee"))).toBeFalsy();
});

test("Nigeria does not automatically require JAMB", () => {
  const questions = deriveEducationQuestions(
    { systemId: "ng-secondary", qualificationId: "waec", exams: [] },
    { acceptedQualificationIds: ["waec"] },
  );
  expect(questions.some((question) => question.key.includes("jamb"))).toBeFalsy();
});

test("JAMB appears only when the actual opportunity requires it", () => {
  const questions = deriveEducationQuestions(
    { systemId: "ng-secondary", qualificationId: "waec", exams: [] },
    { acceptedQualificationIds: ["waec"], requiredExamIds: ["jamb"] },
  );
  expect(questions.map((question) => question.key)).toContain("education.exam.jamb");
});

test("US SAT/ACT appear only when an opportunity requires them", () => {
  const base = { systemId: "us-secondary", qualificationId: "us-high-school", exams: [] };
  expect(deriveEducationQuestions(base, { acceptedQualificationIds: ["us-high-school"] }).some((q) => q.kind === "exam")).toBeFalsy();
  expect(deriveEducationQuestions(base, { requiredExamIds: ["sat"] }).map((q) => q.key)).toContain("education.exam.sat");
});

test("UK A-level context does not invent SAT", () => {
  const questions = deriveEducationQuestions(
    { systemId: "uk-england-wales-ni", qualificationId: "a-level", exams: [] },
    { acceptedQualificationIds: ["a-level"] },
  );
  expect(questions.some((question) => question.key.includes("sat"))).toBeFalsy();
});

test("UK supports Scottish and BTEC paths as distinct education choices", () => {
  const systems = systemsAvailableForStudyCountry("GB");
  expect(systems.find((system) => system.id === "uk-scotland")?.qualifications.map((q) => q.id)).toEqual(expect.arrayContaining(["scottish-highers", "advanced-highers"]));
  expect(systems.find((system) => system.id === "uk-england-wales-ni")?.qualifications.map((q) => q.id)).toContain("btec");
});

test("country compatibility narrows choices without excluding cross-border systems", () => {
  const india = systemsAvailableForStudyCountry("IN").map((system) => system.id);
  const nigeria = systemsAvailableForStudyCountry("NG").map((system) => system.id);
  expect(india).toEqual(expect.arrayContaining(["india-cbse", "india-isc", "international-baccalaureate", "cambridge", "university"]));
  expect(nigeria).toEqual(expect.arrayContaining(["ng-secondary", "international-baccalaureate", "cambridge", "university"]));
});

test("legacy country-only onboarding cannot inject national exams", () => {
  for (const country of ["NG", "IN", "US", "GB"]) {
    const ids = onboardingPlan(country, "undergraduate").map((step) => step.id);
    expect(ids).not.toEqual(expect.arrayContaining(["jamb", "jee-neet", "sat", "alevels"]));
  }
});

test("Arabic locale is RTL and currency conversion stays explicitly approximate", () => {
  expect(directionForLocale("ar-EG")).toBe("rtl");
  const money = formatOriginalAndApproximate({ originalValue: 12000, originalCurrency: "EUR", convertedValue: 10400, convertedCurrency: "GBP", locale: "en-GB" });
  expect(money.original).toContain("€");
  expect(money.approximate).toContain("approximate conversion");
});
