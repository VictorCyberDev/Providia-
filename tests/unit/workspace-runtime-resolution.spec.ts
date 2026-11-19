import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { oppFor } from "../../src/components/workspace/model";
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

  test("missing or removed records are never represented as verified catalogue entries", () => {
    const result = oppFor("not-in-the-runtime-catalogue", [live]);
    expect(result.missing).toBe(true);
    expect(result.officialUrl).toBe("");
    expect(result.provider).toBe("Unknown provider");
  });
});
