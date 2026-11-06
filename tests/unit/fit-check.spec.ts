import { expect, test } from "@playwright/test";
import { fitCheckMatches, fitCheckQuery } from "../../src/lib/fit-check";
import type { Opportunity } from "../../src/data";

const today = "2026-11-06";
const valid: Opportunity = {
  id: "award-2027", slug: "award-2027", title: "Open Science Scholarship",
  shortTitle: "Science Scholarship", summary: "A student scholarship", provider: "University",
  trust: "verified", country: "GB", continent: "europe",
  levels: ["undergraduate"], fields: ["science"], funding: "full",
  amountText: "Tuition", deadline: "2027-01-20", badges: [],
  eligibility: { countries: ["NG", "GH"] }, requirements: [],
  officialUrl: "https://university.example/scholarship", lastVerified: "2026-11-04",
  scamSignals: [], type: "scholarship",
  verification: {
    officialSource: { status: "confirmed", source: "https://university.example/scholarship" },
    eligibility: { status: "confirmed", source: "https://university.example/scholarship" },
    deadline: { status: "confirmed", source: "https://university.example/scholarship" },
    funding: { status: "confirmed" }, provider: { status: "confirmed" },
    applicationPortal: { status: "unchecked" },
  },
};

const params = { nationality: "NG", level: "undergraduate", field: "science" };

test.describe("public scholarship Fit Check", () => {
  test("requires all three explicit answers before showing a shortlist", () => {
    expect(fitCheckQuery({ nationality: "NG", level: "undergraduate" }).ready).toBe(false);
    expect(fitCheckMatches([valid], { nationality: "NG", level: "undergraduate" }, today)).toEqual([]);
  });
  test("returns only source-verified, open, relevant scholarships", () => {
    expect(fitCheckMatches([valid], params, today).map((x) => x.slug)).toEqual(["award-2027"]);
    expect(fitCheckMatches([valid], { ...params, nationality: "US" }, today)).toEqual([]);
    expect(fitCheckMatches([valid], { ...params, field: "medicine" }, today)).toEqual([]);
    expect(fitCheckMatches([valid], { ...params, study: "US" }, today)).toEqual([]);
  });
  test("rejects expired, unverified, not-yet-verified, and non-scholarship items", () => {
    const altered = [
      { ...valid, id: "expired", slug: "expired", deadline: "2026-11-01" },
      { ...valid, id: "stale", slug: "stale", trust: "unverified" as const },
      { ...valid, id: "future-check", slug: "future-check", lastVerified: "2026-12-01" },
      { ...valid, id: "unconfirmed", slug: "unconfirmed", verification: { ...valid.verification!, eligibility: { status: "unconfirmed" as const } } },
      { ...valid, id: "internship", slug: "internship", type: "internship" as const },
    ];
    expect(fitCheckMatches(altered, params, today)).toEqual([]);
  });
});
