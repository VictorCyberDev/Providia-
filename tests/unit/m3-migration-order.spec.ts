import { expect, test } from "@playwright/test";
import { readdirSync } from "node:fs";

test.describe("M3 migration ordering", () => {
  test("M3 migration version prefixes are unique and contiguous", () => {
    const files = readdirSync("supabase/migrations")
      .filter((name) => /^\d{4}_m3_.*\.sql$/.test(name))
      .sort();

    const versions = files.map((name) => name.slice(0, 4));
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions).toEqual([
      "0024", "0025", "0026", "0027", "0028", "0029",
      "0030", "0031", "0032", "0033", "0034", "0035",
    ]);
  });
});
