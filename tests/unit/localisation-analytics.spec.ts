import { expect, test } from "@playwright/test";
import { formatDeadline, instantAt } from "../../src/domain/localisation/deadline";
import { formatFunding } from "../../src/domain/localisation/currency";
import { activationStage, isProductEvent, parseReturnSource, PRODUCT_EVENTS, qualifiedOpportunityActivation, retainedOnDay, scrubProperties, shouldFire, withReturnSource } from "../../src/domain/analytics/events";
import { composeLifecycle } from "../../src/domain/analytics/lifecycle-copy";
import { evaluateFlag, FLAG_DEFAULTS, FLAG_NAMES } from "../../src/lib/flags";

test.describe("deadlines keep the source time zone", () => {
  test("source first, local second", () => {
    const d = formatDeadline({ date: "2026-11-18", time: "23:59", timeZone: "America/New_York", zoneLabel: "ET" }, "Africa/Lagos");
    expect(d.primary).toBe("Closes Nov 18 at 11:59 PM ET");
    expect(d.secondary).toBe("That's Nov 19 at 5:59 AM your time.");
    expect(d.ambiguous).toBe(false);
  });
  test("no source time zone -> not converted, and says so", () => {
    const d = formatDeadline({ date: "2026-11-18", time: "23:59" }, "Africa/Lagos");
    expect(d.ambiguous).toBe(true);
    expect(d.primary).toBe("Closes Nov 18");
    expect(d.secondary).toMatch(/does not state a time zone/);
  });
  test("same zone shows no secondary line; DST is honoured", () => {
    expect(formatDeadline({ date: "2026-11-18", time: "09:00", timeZone: "Europe/London", zoneLabel: "GMT" }, "Europe/London").secondary).toBeUndefined();
    // London is UTC+0 in November, UTC+1 in July.
    expect(instantAt("2026-11-18", "12:00", "Europe/London")).toBe(Date.UTC(2026, 10, 18, 12, 0));
    expect(instantAt("2026-07-18", "12:00", "Europe/London")).toBe(Date.UTC(2026, 6, 18, 11, 0));
  });
});

test.describe("funding shows the official currency first", () => {
  test("official figure is primary; conversion is a marked estimate", () => {
    const f = formatFunding({ amount: 20000, currency: "USD" }, "NGN", { NGN: 1500 });
    expect(f.primary).toBe("$20,000 USD");
    expect(f.secondary).toBe("≈ 30 million NGN (estimate, not the official figure)");
  });
  test("no rate or same currency -> no conversion invented", () => {
    expect(formatFunding({ amount: 20000, currency: "USD" }, "NGN").secondary).toBeUndefined();
    expect(formatFunding({ amount: 20000, currency: "USD" }, "USD", { NGN: 1 }).secondary).toBeUndefined();
    expect(formatFunding({ amount: 20000, currency: "USD" }, "XYZ", { NGN: 1500 }).secondary).toBeUndefined();
  });
});

test.describe("product analytics", () => {
  test("every required event is in the vocabulary", () => {
    for (const n of ["signup_started","signup_completed","education_country_confirmed","education_level_set","field_set","first_matches_rendered","match_opened","eligibility_viewed","profile_requirement_requested","profile_requirement_completed","match_confidence_changed","scholarship_saved","application_started","application_viewed","requirement_viewed","requirement_started","requirement_completed","document_added","application_ready","application_submitted","session_returned","notification_opened","upgrade_viewed","plus_started"]) expect(isProductEvent(n), n).toBe(true);
    expect(PRODUCT_EVENTS).toHaveLength(24);
    expect(isProductEvent("buy_my_data")).toBe(false);
  });
  test("sensitive data never leaves the device", () => {
    const out = scrubProperties({ fullName: "Ada Obi", email: "ada@x.com", phone: "+2348012345678", passportNumber: "A123", examNo: "123", documentContent: "secret", fileUrl: "https://x", ip: "1.2.3.4", bankBalance: 5,
      note: "write to ada@x.com", digits: "+234 801 234 5678", surface: "detail", country: "NG", pct: 91, ok: true });
    expect(out).toEqual({ surface: "detail", country: "NG", pct: 91, ok: true });
  });
  test("milestones fire once per account", () => {
    const fired = new Set<string>(["first_matches_rendered"]);
    expect(shouldFire("first_matches_rendered", fired)).toBe(false);
    expect(shouldFire("scholarship_saved", fired)).toBe(true);
    expect(shouldFire("match_opened", new Set(["match_opened"]))).toBe(true);
  });
  test("activation is not signup", () => {
    expect(activationStage(new Set(["signup_completed"]))).toBe("none");
    expect(activationStage(new Set(["first_matches_rendered"]))).toBe("none");
    expect(activationStage(new Set(["first_matches_rendered", "scholarship_saved"]))).toBe("early");
    expect(activationStage(new Set(["application_started"]))).toBe("deep");
  });
  test("qualified opportunity activation needs results, an opened match and a save/start in the session", () => {
    expect(qualifiedOpportunityActivation(["first_matches_rendered", "match_opened", "scholarship_saved"])).toBe(true);
    expect(qualifiedOpportunityActivation(["first_matches_rendered", "match_opened", "application_started"])).toBe(true);
    expect(qualifiedOpportunityActivation(["first_matches_rendered", "scholarship_saved"])).toBe(false);
    expect(qualifiedOpportunityActivation(["signup_completed"])).toBe(false);
  });
  test("D1/D3/D7/D30 retention counts whole UTC days after signup", () => {
    const signup = Date.UTC(2026, 10, 1, 23, 30);
    expect(retainedOnDay(signup, ["2026-11-01", "2026-11-02"], 1)).toBe(true);
    expect(retainedOnDay(signup, ["2026-11-01", "2026-11-02"], 3)).toBe(false);
    expect(retainedOnDay(signup, ["2026-11-08"], 7)).toBe(true);
    expect(retainedOnDay(signup, ["2026-12-01"], 30)).toBe(true);
  });
  test("return attribution", () => {
    expect(parseReturnSource("?pv_return=email")).toBe("email");
    expect(parseReturnSource("?pv_return=saved_deadline")).toBe("saved_deadline");
    expect(parseReturnSource("?pv_return=<script>")).toBe("direct");
    expect(parseReturnSource("")).toBe("direct");
    expect(withReturnSource("/app/s/x", "email")).toBe("/app/s/x?pv_return=email");
    expect(withReturnSource("/app/s/x?a=1#top", "push")).toBe("/app/s/x?a=1&pv_return=push#top");
    expect(withReturnSource("https://evil.example", "email")).toBe("https://evil.example");
    expect(withReturnSource("//evil.example", "email")).toBe("//evil.example");
  });
});

test.describe("lifecycle messages come from real context", () => {
  test("each message states a true fact and carries return attribution", () => {
    const m = composeLifecycle({ field: "Biotechnology", newMatches: 3, saved: { oppId: "cw", title: "Commonwealth Scholarship", daysLeft: 9 }, application: { appId: "a1", title: "Commonwealth", missingCount: 1, nextLabel: "request your transcript" } });
    expect(m.map((x) => x.title)).toEqual([
      "You still need 1 thing for your Commonwealth application",
      "Commonwealth Scholarship closes in 9 days",
      "3 new Biotechnology scholarships match your profile",
    ]);
    expect(m.map((x) => x.href)).toEqual(["/app/applications/a1?pv_return=email", "/app/s/cw?pv_return=saved_deadline", "/app/explore?pv_return=new_match"]);
  });
  test("nothing true to say -> no message, never a generic nudge", () => {
    expect(composeLifecycle({})).toEqual([]);
    expect(composeLifecycle({ saved: { oppId: "x", title: "X", daysLeft: 40 } })).toEqual([]);
    expect(composeLifecycle({ application: { appId: "a", title: "A", missingCount: 0 } })).toEqual([]);
  });
});

test.describe("feature flags", () => {
  test("the seven rollout flags exist with explicit defaults", () => {
    expect([...FLAG_NAMES]).toEqual(["CONTEXT_ENGINE_V1", "LOCAL_REQUIREMENTS_V1", "SMART_ACTIONS_V1", "VISUAL_OPPORTUNITIES_V1", "SMART_HOME_V1", "TRANSCRIPT_ASSISTANT_V1", "NEW_ONBOARDING_V1"]);
    expect(FLAG_NAMES.every((n) => n in FLAG_DEFAULTS)).toBe(true);
  });
  test("user-visible changes default off", () => {
    for (const n of FLAG_NAMES) if (n !== "CONTEXT_ENGINE_V1") expect(evaluateFlag(FLAG_DEFAULTS[n])).toBe(false);
  });
  test("staged rollout: internal -> cohort -> everyone", () => {
    expect(evaluateFlag("internal", { internal: false })).toBe(false);
    expect(evaluateFlag("internal", { internal: true })).toBe(true);
    expect(evaluateFlag("pct:0", { id: "u1" })).toBe(false);
    expect(evaluateFlag("pct:100", { id: "u1" })).toBe(true);
    expect(evaluateFlag("pct:50", { id: "u1" })).toBe(evaluateFlag("pct:50", { id: "u1" })); // stable
    expect(evaluateFlag("pct:10", { internal: true })).toBe(true);
    expect(evaluateFlag("pct:50", {})).toBe(false);
    expect(evaluateFlag("on")).toBe(true);
    expect(evaluateFlag("garbage")).toBe(false);
    const hits = Array.from({ length: 1000 }, (_, i) => evaluateFlag("pct:30", { id: `user-${i}` })).filter(Boolean).length;
    expect(hits).toBeGreaterThan(200);
    expect(hits).toBeLessThan(400);
  });
});
