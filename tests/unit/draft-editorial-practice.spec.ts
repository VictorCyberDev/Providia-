import { expect, test } from "@playwright/test";
import { getDraftEditorialPractice } from "../../src/lib/learn/draft-editorial-practice";

test("the unreviewed practice requires demo mode AND explicit opt-in", () => {
  expect(getDraftEditorialPractice("personal-statements", "1.0.0", "specific-claims", { demo: false, explicitlyEnabled: true })).toBeNull();
  expect(getDraftEditorialPractice("personal-statements", "1.0.0", "specific-claims", { demo: true, explicitlyEnabled: false })).toBeNull();
  expect(getDraftEditorialPractice("personal-statements", "1.0.0", "specific-claims", { demo: false, explicitlyEnabled: false })).toBeNull();
});

test("the overlay applies to one exact version and lesson, while its worked example is defensible", () => {
  const flags = { demo: true, explicitlyEnabled: true };
  for (const [slug, version, lesson] of [
    ["other", "1.0.0", "specific-claims"],
    ["personal-statements", "1.1.0", "specific-claims"],
    ["personal-statements", "1.0.0", "motivation-and-fit"],
  ]) expect(getDraftEditorialPractice(slug, version, lesson, flags)).toBeNull();
  const practice = getDraftEditorialPractice("personal-statements", "1.0.0", "specific-claims", flags);
  expect(practice?.prompt).toContain("18 distinct person codes");
  expect(practice?.selfCheck).toContain("2/6 and 6/8");
  expect(practice?.selfCheck).toContain("cannot isolate");
  expect(practice?.selfCheck).toContain("with permission");
  const worked = practice!.selfCheck.split("**Worked response (fictional):** ")[1];
  expect(worked.match(/\./g)).toHaveLength(4);
  expect(worked.split(/\s+/).length).toBeLessThanOrEqual(110);
  expect(Math.round((6/8 - 2/6)*1000)/10).toBe(41.7);
});
