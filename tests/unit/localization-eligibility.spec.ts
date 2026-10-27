import { expect, test } from "@playwright/test";
import type { CardOpportunity } from "../../src/data";
import { applicantCountriesOf, studyCountryOf, type LocalizedProfile } from "../../src/domain/localization/profile";
import { countryRule } from "../../src/lib/intel/eligibility";
import { intelProfileOf } from "../../src/lib/intel/profile";
import type { Profile } from "../../src/lib/store";

function legacyProfile(patch: Partial<LocalizedProfile> = {}): Profile {
  return {
    country: "",
    countrySource: "manual",
    phone: "",
    level: "undergraduate",
    isAdult: true,
    dob: null,
    guardian: null,
    course: "",
    yearOfStudy: "",
    institution: "",
    fields: [],
    cgpa: null,
    exams: {},
    onboardingStep: 0,
    onboarded: false,
    skipped: [],
    ...patch,
  } as Profile;
}

const eligibilityListing = {
  eligibility: { countries: ["IN"] },
  levels: ["undergraduate"],
  fields: ["any"],
  funding: "full",
  trust: "verified",
} as CardOpportunity;

test("study country is browsing context, never applicant eligibility", () => {
  const profile = legacyProfile({ studyCountry: "IN", country: "IN", countrySource: "manual" });
  expect(studyCountryOf(profile)).toBe("IN");
  expect(applicantCountriesOf(profile)).toEqual([]);
  const rule = countryRule(eligibilityListing, intelProfileOf(profile, true));
  expect(rule.state).toBe("cannot-tell");
  expect(rule.source).toBe("your-profile");
});

test("explicit citizenship can satisfy applicant-country eligibility", () => {
  const profile = legacyProfile({ studyCountry: "GB", country: "GB", citizenships: ["IN"] });
  const rule = countryRule(eligibilityListing, intelProfileOf(profile, true));
  expect(rule.state).toBe("eligible");
});

test("legacy IP-derived country is ignored even as study context", () => {
  const profile = legacyProfile({ country: "IN", countrySource: "ip" });
  expect(studyCountryOf(profile)).toBeUndefined();
  expect(applicantCountriesOf(profile)).toEqual([]);
});
