import { expect, test } from "@playwright/test";
import { reviewKnownCollectorSnapshot } from "../../src/data/collector-source-corrections";

const anfi = {
  collected: true,
  slug: "all-nations-fellowship-international-scholarship-2027",
  officialUrl: "https://www.allnationsfi.com/scholarship/",
  deadline: "2027-01-15",
  updatedAt: "2026-11-26",
  minCgpa: { value: 3, scale: 4 },
  eligibleCountries: "any",
  amountText: "Tuition and living expenses",
  verification: { officialSource: { status: "confirmed" } },
};
const tka = {
  collected: true,
  slug: "tka-solid-foundations-2027-nigerian-scholarship",
  officialUrl: "https://tkasolidfoundations.org/scholarships/2027-nigerian-scholarship",
  deadline: "2026-12-20",
};

test("ANFI 2027 keeps its correct sponsor and cutoff but not unsupported award or email instructions", () => {
  const r = reviewKnownCollectorSnapshot(anfi)!;
  expect(r).toMatchObject({ slug: anfi.slug, officialUrl: anfi.officialUrl, deadline: anfi.deadline, minCgpa: null, eligibleCountries: [], amountText: "" });
  expect(r.verification).not.toHaveProperty("officialSource");
  expect(r.article).toMatchObject({ howToApply: expect.arrayContaining([expect.stringContaining("Apply NOW"), expect.stringContaining("not document submissions")]) });
  expect(JSON.stringify(r)).not.toContain("@gmail.com");
  expect(JSON.stringify(r)).not.toContain("Tuition and living expenses");
  expect(anfi.amountText).toBe("Tuition and living expenses");
});

test("TKA exact sponsor-declared closed intake is withheld even if marked live", () => {
  expect(reviewKnownCollectorSnapshot({ ...tka, status: "live" })).toBeNull();
});

test("No corrections for unrelated hosts, subsequent ANFI snapshots or noncollector entries", () => {
  for (const row of [
    { ...anfi, updatedAt: "2026-12-04" },
    { ...anfi, officialUrl: "https://www.allnationsfi.com.example.org/scholarship" },
    { ...anfi, collected: false },
    { ...tka, deadline: "2027-12-20" },
    { ...tka, slug: "unrelated-programme" },
  ]) expect(reviewKnownCollectorSnapshot(row)).toBe(row);
});
