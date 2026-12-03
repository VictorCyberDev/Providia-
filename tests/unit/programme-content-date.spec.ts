import { expect, test } from "@playwright/test";
import { programmeContentDate } from "../../src/lib/search/programme-content-date";

test("article content dates use explicit, valid historical dates without inventing a verification or a time", () => {
  const today = "2026-12-03";
  expect(programmeContentDate(today, today)).toBe(today);
  expect(programmeContentDate("2026-09-26", today)).toBe("2026-09-26");
  expect(programmeContentDate("2024-02-29", today)).toBe("2024-02-29");
  for (const date of [undefined, "", "2026-02-29", "2026-13-01", "2026-12-04", "2026-12-03T00:00:00Z"]) {
    expect(programmeContentDate(date, today)).toBeUndefined();
  }
});
