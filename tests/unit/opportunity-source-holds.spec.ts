import { expect, test } from "@playwright/test";
import { isTka2027Held, TKA_2027_HOLD } from "../../src/data/opportunity-source-holds";

test("the closed TKA 2027 cycle is held by slug or exact official source", () => {
  expect(isTka2027Held(TKA_2027_HOLD.slug)).toBe(true);
  expect(isTka2027Held("collector-alias", TKA_2027_HOLD.source + "/?ref=example")).toBe(true);
});

test("the hold does not hide other cycles or unrelated hosts", () => {
  expect(isTka2027Held("tka-nigeria-2026", "https://tkasolidfoundations.org/scholarships/2026-nigerian-scholarship")).toBe(false);
  expect(isTka2027Held("other", "https://example.com/scholarships/2027-nigerian-scholarship")).toBe(false);
  expect(isTka2027Held("other", "not a URL")).toBe(false);
});
