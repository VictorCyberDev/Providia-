import { expect, test } from "@playwright/test";
import { FEATURES, featureAccess, limitReached, windowStart } from "../../src/domain/commercial/features";

const free = { accessPlan: "free" as const, entitlementSource: "none" as const, entitlementStatus: "none" as const };
const plus = (source: "verified_payment" | "trial" | "admin_grant" | "referral_reward" | "institution_sponsored" = "verified_payment") => ({ accessPlan: "plus" as const, entitlementSource: source, entitlementStatus: "active" as const });

test.describe("free / plus feature policy", () => {
  test("free keeps the core product; plus lifts limits; unknown features are null", () => {
    expect(featureAccess("discovery.search", free)).toMatchObject({ enabled: true, limit: null, via: "free" });
    expect(featureAccess("application.letters", free)).toMatchObject({ enabled: true, limit: 5, reset: "month" });
    expect(featureAccess("application.letters", plus())).toMatchObject({ enabled: true, limit: null, via: "plus" });
    expect(featureAccess("career.deepAnalysis", free)).toMatchObject({ enabled: false });
    expect(featureAccess("career.deepAnalysis", plus("referral_reward"))).toMatchObject({ enabled: true });
    expect(featureAccess("no.such.feature", free)).toBeNull();
  });
  test("any way of holding active Plus counts as access (payment is not required); an expired one does not", () => {
    for (const s of ["trial", "admin_grant", "referral_reward", "institution_sponsored"] as const) expect(featureAccess("vault.documents", plus(s))?.limit).toBeNull();
    expect(featureAccess("vault.documents", { accessPlan: "free", entitlementSource: "trial", entitlementStatus: "expired" })?.limit).toBe(10);
  });
  test("limits and windows", () => {
    const a = featureAccess("application.aiDrafts", free)!;
    expect(limitReached(a, 2)).toBe(false);
    expect(limitReached(a, 3)).toBe(true);
    expect(limitReached(featureAccess("application.aiDrafts", plus())!, 1_000_000)).toBe(false);
    expect(limitReached(featureAccess("career.deepAnalysis", free)!, 0)).toBe(false);
    const now = new Date("2026-10-30T15:00:00Z"); // a Friday
    expect(windowStart("day", now)?.toISOString()).toBe("2026-10-30T00:00:00.000Z");
    expect(windowStart("week", now)?.toISOString()).toBe("2026-10-26T00:00:00.000Z");
    expect(windowStart("month", now)?.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(windowStart("never", now)).toBeNull();
  });
  test("every entry is well formed: unique keys, an upgrade message wherever a limit exists, plus never below free", () => {
    expect(new Set(FEATURES.map((f) => f.key)).size).toBe(FEATURES.length);
    for (const f of FEATURES) {
      if (f.free.limit !== null || !f.free.enabled) expect(f.upgradeMessage, f.key).not.toBe("");
      if (f.free.enabled && f.plus.enabled && f.free.limit !== null && f.plus.limit !== null) expect(f.plus.limit, f.key).toBeGreaterThanOrEqual(f.free.limit);
      expect(!f.free.enabled ? f.plus.enabled : true, f.key).toBe(true);
    }
  });
});
