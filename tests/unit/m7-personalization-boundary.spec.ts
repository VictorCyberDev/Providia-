import { expect, test } from "@playwright/test";
import type { Profile } from "../../src/lib/store";
import { intelProfileOf } from "../../src/lib/intel/profile";

function storedProfile(): Profile {
  return {
    country: "GB",
    countrySource: "manual",
    studyCountry: "GB",
    citizenships: ["NG"],
    legalResidences: [],
    level: "undergraduate",
    fields: ["science"],
    course: "Biotechnology",
    cgpa: { value: 4.42, scale: 5 },
    goals: ["scholarship", "fellowship"],
    constraints: { fullFundingOnly: true, destinations: ["GB", "CA"] },
  } as unknown as Profile;
}

test.describe("M7 personalization boundary", () => {
  test("personalization off preserves only explicit eligibility/study context and level", () => {
    const intel = intelProfileOf(storedProfile(), false);

    expect(intel.applicantCountries).toEqual(["NG"]);
    expect(intel.studyCountry).toBe("GB");
    expect(intel.country).toBe(""); // legacy current-location sentinel: never inferred from study/citizenship
    expect(intel.level).toBe("undergraduate");
    expect(intel.fields).toEqual([]);
    expect(intel.course).toBe("");
    expect(intel.cgpa).toBeNull();
    expect(intel.goals).toEqual([]);
    expect(intel.constraints).toEqual({});
  });

  test("personalization on preserves explicitly stored matching inputs without collapsing country dimensions", () => {
    const intel = intelProfileOf(storedProfile(), true);

    expect(intel.applicantCountries).toEqual(["NG"]);
    expect(intel.studyCountry).toBe("GB");
    expect(intel.country).toBe("");
    expect(intel.level).toBe("undergraduate");
    expect(intel.fields).toEqual(["science"]);
    expect(intel.course).toBe("Biotechnology");
    expect(intel.cgpa).toEqual({ value: 4.42, scale: 5 });
    expect(intel.goals).toEqual(["scholarship", "fellowship"]);
    expect(intel.constraints).toEqual({ fullFundingOnly: true, destinations: ["GB", "CA"] });
  });
});
