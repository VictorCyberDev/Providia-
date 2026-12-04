import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import { openDiscoveryInventory } from "../../src/lib/search/opportunities-index";

const TODAY = "2026-12-04";
const cycle = (id: string, overrides: Partial<Opportunity> = {}) => ({
  id, slug: id, title: id, type: "scholarship", trust: "verified", deadline: "2026-12-10",
  ...overrides,
}) as Opportunity;

test("public discovery excludes future, blocked, past, and invalid cycles before counting or featuring them", () => {
  const result = openDiscoveryInventory([
    cycle("future", { opens: "2026-12-08" }),
    cycle("past", { deadline: "2026-12-03" }),
    cycle("blocked", { trust: "warning" }),
    cycle("bad-close", { deadline: "2026-12-41" }),
    cycle("bad-open", { opens: "2026-11-31" }),
    cycle("unknown-close", { deadline: "" }),
    cycle("closing-today", { deadline: TODAY }),
    cycle("opening-today", { opens: TODAY }),
    cycle("fellowship", { type: "fellowship" }),
  ], TODAY);
  expect(result.open).toBe(3);
  expect(result.scholarships).toBe(2);
  expect(result.featured.map(({ id }) => id)).toEqual(["closing-today", "fellowship", "opening-today"]);
});

test("public discovery counts evergreen programme paths once and prefers the earliest open cycle", () => {
  const result = openDiscoveryInventory([
    cycle("closing-later", { slug: "same-programme", deadline: "2026-12-12" }),
    cycle("upcoming", { slug: "same-programme", opens: "2026-12-05", deadline: "2026-12-05" }),
    cycle("first-open", { slug: "same-programme", deadline: "2026-12-07" }),
    cycle("elsewhere", { type: "fellowship" }),
  ], TODAY);
  expect(result.open).toBe(2);
  expect(result.scholarships).toBe(1);
  expect(result.featured.map(({ id }) => id)).toEqual(["first-open", "elsewhere"]);
});

test("the visible cards and structured list can share a capped sample without reducing total inventory", () => {
  const rows = Array.from({ length: 40 }, (_, index) => cycle(`programme-${String(index).padStart(2, "0")}`));
  const result = openDiscoveryInventory(rows.toReversed(), TODAY);
  expect(result.open).toBe(40);
  expect(result.scholarships).toBe(40);
  expect(result.featured.map(({ id }) => id)).toEqual(rows.slice(0, 36).map(({ id }) => id));
});
