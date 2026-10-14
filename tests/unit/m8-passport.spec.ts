import { expect, test } from "@playwright/test";
import { buildApplicationPassport } from "../../src/lib/intel/passport";
import { defaultProfile, type VaultDoc } from "../../src/lib/store";

const NOW = Date.UTC(2026, 9, 14, 0, 0, 0);
const DAY = 86_400_000;

test.describe("M8 Application Passport", () => {
  test("derives known and missing evidence without creating a second document store", () => {
    const profile = {
      ...defaultProfile,
      country: "NG",
      level: "undergraduate" as const,
      course: "Biotechnology",
      institution: "Federal University of Technology Owerri",
      cgpa: { value: 4.5, scale: 5 as const },
    };
    const vault: VaultDoc[] = [
      { id: "sid", name: "Student ID", type: "student-id", size: 100, mime: "image/jpeg", addedAt: NOW - 20 * DAY, usedIn: [] },
    ];

    const passport = buildApplicationPassport(profile, vault, undefined, NOW);
    expect(passport.facts.find((i) => i.key === "country")).toMatchObject({ value: "NG", status: "known", source: "profile" });
    expect(passport.documents.find((i) => i.key === "student-id")).toMatchObject({ value: "Student ID", status: "known", source: "vault" });
    expect(passport.documents.find((i) => i.key === "passport")).toMatchObject({ value: null, status: "missing", source: "vault" });
  });

  test("age review is explicit and does not claim a document is expired", () => {
    const oldPassport: VaultDoc = {
      id: "passport-old",
      name: "Passport data page",
      type: "passport",
      size: 100,
      mime: "application/pdf",
      addedAt: NOW - 400 * DAY,
      usedIn: [],
    };
    const passport = buildApplicationPassport(defaultProfile, [oldPassport], undefined, NOW);
    const item = passport.documents.find((i) => i.key === "passport");
    expect(item).toMatchObject({ status: "review-age" });
    expect(item?.note).toContain("confirm it is still current");
    expect(item?.note?.toLowerCase()).not.toContain("expired");
    expect(item?.note?.toLowerCase()).not.toContain("invalid");
  });
});
