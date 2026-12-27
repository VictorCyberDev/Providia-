import { expect, test } from "@playwright/test";
import { normalizeProfile } from "../../src/lib/store";

test.describe("legacy country confirmation", () => {
  test("an IP-derived country remains a suggestion until explicitly confirmed", () => {
    const profile = normalizeProfile({ country: "ng", countrySource: "ip" });
    expect(profile.country).toBe("NG");
    expect(profile.countryConfirmed).toBe(false);
  });

  test("a legacy manually selected country remains confirmed", () => {
    const profile = normalizeProfile({ country: "gb", countrySource: "manual" });
    expect(profile.country).toBe("GB");
    expect(profile.countryConfirmed).toBe(true);
  });

  test("an explicit confirmation flag overrides legacy inference", () => {
    expect(normalizeProfile({ country: "NG", countrySource: "manual", countryConfirmed: false }).countryConfirmed).toBe(false);
    expect(normalizeProfile({ country: "NG", countrySource: "ip", countryConfirmed: true }).countryConfirmed).toBe(true);
  });

  test("an empty country is never confirmed, even if a stale flag says true", () => {
    expect(normalizeProfile({ country: "", countrySource: "manual" }).countryConfirmed).toBe(false);
    expect(normalizeProfile({ country: "", countrySource: "ip", countryConfirmed: true }).countryConfirmed).toBe(false);
  });
});
