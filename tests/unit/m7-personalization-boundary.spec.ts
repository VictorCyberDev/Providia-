import { expect, test } from "@playwright/test";
import type { Profile } from "../../src/lib/store";
import { intelProfileOf } from "../../src/lib/intel/profile";

function storedProfile(): Profile {
  return {
    country: "NG",
    level: "undergraduate",
    fields: ["science"],
    course: "Biotechnology",
    cgpa: { value: 4.42, scale: 5 },
    goals: ["scholarship", "fellowship"],
    constraints: { fullFundingOnly: true, destinations: ["GB", "CA"] },
  } as unknown as Profile;
}

test.describe("M7 personalization boundary", () => {
  test("essential matching inputs are used whether or not the optional switch is on", () => {
    const off = intelProfileOf(storedProfile(), false);
    const on = intelProfileOf(storedProfile(), true);

    // The education profile the student typed in is the service they asked for: it must never be crippled by a consent flag.
    expect(off).toEqual(on);
    expect(off.country).toBe("NG");
    expect(off.level).toBe("undergraduate");
    expect(off.fields).toEqual(["science"]);
    expect(off.course).toBe("Biotechnology");
    expect(off.cgpa).toEqual({ value: 4.42, scale: 5 });
    expect(off.goals).toEqual(["scholarship", "fellowship"]);
    expect(off.constraints).toEqual({ fullFundingOnly: true, destinations: ["GB", "CA"] });
  });

  test("the stored matching inputs are preserved exactly", () => {
    const intel = intelProfileOf(storedProfile(), true);

    expect(intel.country).toBe("NG");
    expect(intel.level).toBe("undergraduate");
    expect(intel.fields).toEqual(["science"]);
    expect(intel.course).toBe("Biotechnology");
    expect(intel.cgpa).toEqual({ value: 4.42, scale: 5 });
    expect(intel.goals).toEqual(["scholarship", "fellowship"]);
    expect(intel.constraints).toEqual({ fullFundingOnly: true, destinations: ["GB", "CA"] });
  });
});
