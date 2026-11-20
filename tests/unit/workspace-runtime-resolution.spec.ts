import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { daysLeftOf, oppFor, unresolvedSavedOpportunityIds } from "../../src/components/workspace/model";
import type { Opportunity } from "../../src/data/types";

const editorial = OPPORTUNITIES[0]!;

const live: Opportunity = {
  ...editorial,
  id: "live-only-supabase-cycle-2027",
  slug: "live-only-supabase-cycle-2027",
  title: "Live University Funding Programme 2027",
  shortTitle: "Live Funding Programme",
  provider: "Official University",
  deadline: "2027-06-15",
  officialUrl: "https://university.example.edu/apply",
  requirements: [{ doc: "transcript", label: "Official transcript", status: "verify" }],
};

test.describe("M00 live opportunity continuity across saved applications", () => {
  test("a live-only catalogue opportunity can be resolved for the application and statement workflow", () => {
    const result = oppFor(live.id, [live]);
    expect(result.missing).toBe(false);
    expect(result.title).toBe(live.title);
    expect(result.deadline).toBe(live.deadline);
    expect(result.officialUrl).toBe(live.officialUrl);
    expect(result.requirements).toEqual(live.requirements);
  });

  test("runtime authority wins when a programme ID is also present in bundled editorial data", () => {
    const changed = { ...live, id: editorial.id, slug: editorial.slug };
    const result = oppFor(editorial.id, [changed]);
    expect(result.title).toBe(changed.title);
    expect(result.officialUrl).toBe(changed.officialUrl);
  });

  test("legacy browser-saved editorial opportunities remain accessible", () => {
    expect(oppFor(editorial.id, [live]).title).toBe(editorial.title);
    expect(oppFor(editorial.id).missing).toBe(false);
  });

  test("withdrawn and temporarily missing live-only records preserve saved work without fake source URLs", () => {
    expect(unresolvedSavedOpportunityIds(["withdrawn-runtime-2027", "withdrawn-runtime-2027"], ["withdrawn-runtime-2027", live.id], [live])).toEqual(["withdrawn-runtime-2027"]);
    const missing = oppFor("withdrawn-runtime-2027", [live]);
    expect(missing.missing).toBe(true);
    expect(missing.officialUrl).toBe("");
  });

  test("reappearance clears the unresolved marker but does not remove the saved record; editorial remains compatible", () => {
    expect(unresolvedSavedOpportunityIds([live.id], [live.id], [])).toEqual([live.id]);
    expect(unresolvedSavedOpportunityIds([live.id], [live.id], [live])).toEqual([]);
    expect(unresolvedSavedOpportunityIds([editorial.id], [editorial.id], [])).toEqual([]);
  });

  test("deadlines are evaluated against real UTC dates instead of the fixed demo clock", () => {
    expect(daysLeftOf("2026-11-01", "2026-11-20")).toBe(-19);
    expect(daysLeftOf("2026-11-20", "2026-11-20")).toBe(0);
    expect(daysLeftOf("2026-12-04", "2026-11-20")).toBe(14);
    expect(daysLeftOf(null, "2026-11-20")).toBeNull();
  });

  test("missing or removed records are never represented as verified catalogue entries", () => {
    const result = oppFor("not-in-the-runtime-catalogue", [live]);
    expect(result.missing).toBe(true);
    expect(result.officialUrl).toBe("");
    expect(result.provider).toBe("Unknown provider");
  });
});
