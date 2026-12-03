import { expect, test } from "@playwright/test";
import { cohortSummary, institutionPilotEnabled } from "../../src/lib/growth/institution-pilot";

test("cohort acquisition is unpublished unless explicitly enabled", () => {
  for (const flag of [undefined, "", "true", "0", " 1"]) expect(institutionPilotEnabled(flag, "example.test")).toBe(false);
  expect(institutionPilotEnabled("1", "example.test")).toBe(true);
  for (const domain of [undefined, "", "localhost", "user@example.test", "-pilot.test", "example.test:25", "example..test"]) {
    expect(institutionPilotEnabled("1", domain)).toBe(false);
  }
});
test("reporting suppresses small cells and their complements", () => {
  for (const example of [[0, 0], [4, 1], [25, 4], [8, 5], [9, 9], [15, 16], [20, -1], [5.5, 5]]) {
    expect(cohortSummary(example[0]!, example[1]!)).toEqual({ status: "suppressed" });
  }
});
test("a reportable cohort returns only aggregate counts and whole-number rate", () => {
  expect(cohortSummary(28, 11)).toEqual({ status: "ready", uniqueSessions: 28, completedSaves: 11, saveRatePercent: 39 });
});
