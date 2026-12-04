import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { reviewKnownCollectorSnapshot } from "../../src/data/collector-source-corrections";

const official = "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/";
const courseList = "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-eligible-courses/";
const old = {
  collected: true,
  slug: "2027-commonwealth-shared-scholarship",
  officialUrl: official,
  deadline: "2026-12-08",
  deadlineNote: "16:00 GMT",
  updatedAt: "2026-10-27",
  lastVerified: "2026-10-27",
  eligibleCountries: "any",
  funding: "full",
  summary: "A UK government scholarship for Master’s studies, open to African nationals from eligible Commonwealth countries, covering tuition and living costs.",
  article: {
    dek: "Old",
    howToApply: ["1. Secure admission to a UK Master’s course at a participating university."],
    whatYouGet: "Existing award detail",
  },
  requirements: [
    { doc: "passport", label: "Proof", status: "confirmed" },
    { doc: "recommendation", label: "Two institutional references", status: "confirmed" },
  ],
  sources: [official],
};

test("the old CSC 2027/28 row gets the verified country list and correct application order", () => {
  const result = reviewKnownCollectorSnapshot(old);
  assert.ok(result);
  assert.notEqual(result, old);
  const article = result.article as typeof old.article;
  const requirements = result.requirements as typeof old.requirements;
  const countries = result.eligibleCountries as string[];
  const verification = result.verification as Record<string, { source: string; checkedAt: string }>;
  for (const key of ["slug", "officialUrl", "deadline", "deadlineNote", "updatedAt", "lastVerified", "funding"] as const) {
    assert.equal(result[key], old[key]);
  }
  assert.equal(article.whatYouGet, old.article.whatYouGet);
  assert.equal(countries.length, 43);
  assert.equal(new Set(countries).size, 43);
  for (const code of ["IN", "BD", "PK", "NG", "GH", "JM", "SH", "FJ"]) assert.ok(countries.includes(code), code);
  for (const code of ["US", "CA", "GB", "RU"]) assert.ok(!countries.includes(code), code);
  assert.match(String(result.eligibilityNote), /refugee status and permanent residence/);
  assert.match(article.howToApply[0], /check your university/);
  assert.match(article.howToApply[1], /16:00 GMT on 8 December 2026/);
  assert.match(article.howToApply[2], /Strathclyde.*wait.*nomination/);
  assert.match(requirements[1].label, /At least two signed references as PDFs/);
  assert.equal(requirements[0], old.requirements[0]);
  assert.ok((result.sources as string[]).includes(courseList));
  assert.equal(verification.eligibility.source, official);
  assert.equal(verification.eligibility.checkedAt, "2026-12-04");
  assert.equal(verification.funding, undefined);
  assert.equal(old.eligibleCountries, "any");
});

test("unrelated courses and twelve types of fresher or different snapshots keep their original identity", () => {
  for (const update of [
    { collected: false },
    { slug: "university-of-strathclyde-commonwealth-shared-scholarship-2027" },
    { officialUrl: official + "?changed=1" },
    { deadline: "2026-12-09" },
    { deadlineNote: "17:00 GMT" },
    { updatedAt: "2026-12-04" },
    { lastVerified: "2026-12-04" },
    { eligibleCountries: ["NG"] },
    { verification: { deadline: { status: "confirmed" } } },
    { summary: "Different summary" },
    { article: { ...old.article, howToApply: ["New process"] } },
    { requirements: [] },
  ]) {
    const row = { ...old, ...update };
    assert.equal(reviewKnownCollectorSnapshot(row), row);
  }
});
