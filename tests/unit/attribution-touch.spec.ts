import { expect, test } from "@playwright/test";
import { channelOfTouch, parseTouch, validTouch } from "../../src/domain/attribution/touch";

const NOW = new Date("2026-10-30T12:00:00Z");

test.describe("attribution touches", () => {
  test("a direct visit records nothing, so unknown stays unknown", () => {
    expect(parseTouch("https://providia.app/", "", NOW)).toBeNull();
    expect(parseTouch("https://providia.app/scholarships", "https://providia.app/", NOW)).toBeNull();
    expect(channelOfTouch(null)).toBe("unknown");
  });
  test("campaign tags, referral code and external referrer are captured; query string and full referrer are not", () => {
    const t = parseTouch("https://providia.app/scholarships?utm_source=Newsletter&utm_medium=email&utm_campaign=Oct_Drop&ref=ab12cd&secret=1", "https://www.google.com/search?q=private", NOW)!;
    expect(t).toMatchObject({ source: "newsletter", medium: "email", campaign: "oct_drop", ref: "ab12cd", referrerHost: "google.com", landing: "/scholarships" });
    expect(JSON.stringify(t)).not.toMatch(/secret|private|search/);
  });
  test("hostile or malformed tags are dropped", () => {
    const t = parseTouch("https://providia.app/?utm_source=<script>&utm_campaign=ok&ref=NOT%20VALID!", "", NOW)!;
    expect(t.source).toBeNull();
    expect(t.ref).toBeNull();
    expect(t.campaign).toBe("ok");
  });
  test("channels: search, paid, partner, referral", () => {
    expect(channelOfTouch(parseTouch("https://providia.app/", "https://www.bing.com/", NOW))).toBe("organic_search");
    expect(channelOfTouch(parseTouch("https://providia.app/?utm_source=g&utm_medium=cpc", "", NOW))).toBe("paid");
    expect(channelOfTouch(parseTouch("https://providia.app/?utm_source=x&utm_medium=creator", "", NOW))).toBe("creator");
    expect(channelOfTouch(parseTouch("https://providia.app/?ref=abc123", "", NOW))).toBe("referral");
  });
  test("the server rejects a touch with a query string in the landing path, bad dates or nothing useful", () => {
    const good = { source: "a", medium: null, campaign: null, ref: null, referrerHost: null, landing: "/x", at: NOW.toISOString() };
    expect(validTouch(good)).not.toBeNull();
    expect(validTouch({ ...good, landing: "/x?email=a@b.c" })).toBeNull();
    expect(validTouch({ ...good, at: "yesterday" })).toBeNull();
    expect(validTouch({ ...good, source: null })).toBeNull();
    expect(validTouch("x")).toBeNull();
  });
});
