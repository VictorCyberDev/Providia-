import { expect, test } from "@playwright/test";
import { contentHash, deadlineAppearsInText, isSafePublicUrl, normalizeSourceUrl, recheckOrder } from "../../src/lib/collector/observe";

test.describe("deadline appears on the official page", () => {
  const yes = (t: string, iso = "2026-10-15") => expect(deadlineAppearsInText(t, iso), t).toBe(true);
  const no = (t: string, iso = "2026-10-15") => expect(deadlineAppearsInText(t, iso), t).toBe(false);
  test("recognises the common written forms", () => {
    yes("Applications close on 15 October 2026.");
    yes("Deadline: October 15, 2026");
    yes("Deadline: Oct 15 2026");
    yes("closes 15th Oct. 2026 at noon");
    yes("2026-10-15");
    yes("15/10/2026");
    yes("10/15/2026");
    yes("Sept 5, 2026", "2026-09-05");
  });
  test("does not confirm a different or partial date", () => {
    no("Applications close on 16 October 2026.");
    no("Applications close on 15 October 2025.");
    no("15 October");
    no("115 October 2026");
    no("15 October 20261");
    no("Applications are open all year.");
    no("", "not-a-date");
  });
});

test.describe("source observation helpers", () => {
  test("normalised URLs ignore tracking, fragments, case of host and trailing slash", () => {
    expect(normalizeSourceUrl("https://Example.org/apply/?utm_source=x&b=2&a=1#top")).toBe("https://example.org/apply?a=1&b=2");
    expect(normalizeSourceUrl("https://example.org/")).toBe("https://example.org/");
  });
  test("content hash ignores whitespace and case, and differs for different text", () => {
    expect(contentHash("Hello   World\n")).toBe(contentHash("hello world"));
    expect(contentHash("hello world")).not.toBe(contentHash("hello worlds"));
    expect(contentHash("x")).toMatch(/^[a-f0-9]{64}$/);
  });
  test("recheck order: deadlines within 30 days first (nearest first), then never-checked, then oldest check", () => {
    const c = (slug: string, deadline: string, last: string | null) => ({ slug, cycleId: slug, deadline, officialUrl: "https://x.test", lastCheckedAt: last });
    const order = recheckOrder(
      [c("far-never", "2027-06-01", null), c("far-old", "2027-06-01", "2026-09-01T00:00:00Z"), c("soon-20", "2026-11-13", "2026-10-23T00:00:00Z"), c("soon-5", "2026-10-29", "2026-10-23T00:00:00Z"), c("far-new", "2027-06-01", "2026-10-20T00:00:00Z")],
      "2026-10-24",
    ).map((x) => x.slug);
    expect(order).toEqual(["soon-5", "soon-20", "far-never", "far-old", "far-new"]);
  });
});

test.describe("source URLs are untrusted", () => {
  test("only https URLs on public named hosts are fetched", () => {
    expect(isSafePublicUrl("https://www.chevening.org/apply")).toBe(true);
    for (const bad of ["http://example.org", "https://127.0.0.1/x", "https://169.254.169.254/latest", "https://localhost/x", "https://intranet/x", "https://printer.local/x", "https://user:pw@example.org/", "https://example.org:8443/", "https://[::1]/", "ftp://example.org", "not a url", "https://2130706433/"])
      expect(isSafePublicUrl(bad), bad).toBe(false);
  });
});
