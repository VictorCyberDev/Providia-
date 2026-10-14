import { expect, test } from "@playwright/test";
import type { FieldCheck, Opportunity, Verification } from "../../src/data/types";
import { assessEligibility } from "../../src/lib/intel/eligibility";
import { assessMatch, fitLabel } from "../../src/lib/intel/match";
import { assessPriority, comparePriority } from "../../src/lib/intel/priority";
import type { IntelProfile } from "../../src/lib/intel/profile";

const TODAY = "2026-10-14";
const future = (days: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

function field(status: FieldCheck["status"] = "confirmed", checkedAt = TODAY): FieldCheck {
  return { status, checkedAt, source: "https://example.org/award", method: "editorial", evidence: "Checked against the official page" };
}

function verification(eligibility: FieldCheck = field()): Verification {
  return {
    officialSource: field(),
    applicationPortal: field(),
    deadline: field(),
    funding: field(),
    eligibility,
    provider: field(),
  };
}

function opp(over: Partial<Opportunity> = {}): Opportunity {
  return {
    id: "m7-award",
    slug: "m7-award",
    title: "M7 Test Award 2027",
    shortTitle: "M7 Test Award",
    summary: "Test only",
    provider: "Example Foundation",
    trust: "verified",
    country: "GB",
    continent: "europe",
    levels: ["postgraduate"],
    fields: ["engineering"],
    funding: "full",
    amountText: "Full tuition",
    deadline: future(45),
    badges: [],
    eligibility: { countries: ["NG"] },
    requirements: [],
    officialUrl: "https://example.org/award",
    lastVerified: TODAY,
    scamSignals: [],
    type: "scholarship",
    verification: verification(),
    ...over,
  };
}

function person(over: Partial<IntelProfile> = {}): IntelProfile {
  return {
    country: "NG",
    level: "postgraduate",
    fields: ["engineering"],
    course: "Electrical Engineering",
    cgpa: null,
    goals: ["scholarship"],
    constraints: { fullFundingOnly: true, destinations: ["GB"] },
    ...over,
  };
}

test.describe("M7 evidence-aware eligibility", () => {
  test("fresh confirmed evidence permits an explicit eligible result", () => {
    const r = assessEligibility(opp(), person(), TODAY);
    expect(r).toMatchObject({ state: "eligible", basis: "confirmed", evidenceState: "verified", confidence: "high" });
  });

  test("confirmed mismatch is required for an explicit not-eligible result", () => {
    const r = assessEligibility(opp(), person({ country: "IN" }), TODAY);
    expect(r).toMatchObject({ state: "not-eligible", basis: "confirmed", evidenceState: "verified" });
    expect(r.rules.some((x) => x.state === "not-eligible")).toBe(true);
  });

  test("missing student data is need-more-information, never a pass or fail", () => {
    const r = assessEligibility(opp(), person({ country: "" }), TODAY);
    expect(r).toMatchObject({ state: "cannot-tell", basis: "profile-missing" });
  });

  test("stale eligibility evidence blocks strong yes/no claims", () => {
    const stale = field("confirmed", "2026-08-01");
    const yes = assessEligibility(opp({ verification: verification(stale) }), person(), TODAY);
    const no = assessEligibility(opp({ verification: verification(stale) }), person({ country: "IN" }), TODAY);
    expect(yes).toMatchObject({ state: "likely", basis: "listing-review", evidenceState: "needs-recheck" });
    expect(no).toMatchObject({ state: "likely", basis: "listing-review", evidenceState: "needs-recheck" });
  });

  test("conflicting evidence and unevaluable free-text conditions require review", () => {
    const conflict = assessEligibility(opp({ verification: verification(field("changed")) }), person(), TODAY);
    expect(conflict).toMatchObject({ state: "likely", basis: "listing-review", evidenceState: "conflicting" });
    const conditions = assessEligibility(opp({ eligibility: { countries: ["NG"], note: "Must demonstrate leadership potential" } }), person(), TODAY);
    expect(conditions).toMatchObject({ state: "likely", basis: "listing-review" });
  });
});

test.describe("M7 fit and private priority", () => {
  test("fit is qualitative in student-facing copy and not a probability percentage", () => {
    const m = assessMatch(opp(), person(), TODAY);
    expect(m.fit.band).toBe("strong");
    expect(fitLabel(m)).toBe("Strong fit");
    expect(fitLabel(m)).not.toContain("%");
  });

  test("warning listings are never prioritized", () => {
    const o = opp({ trust: "warning", scamSignals: ["asks-payment"] });
    expect(assessPriority(o, assessMatch(o, person(), TODAY), TODAY)).toBeNull();
  });

  test("confirmed-ineligible listings are never prioritized", () => {
    const o = opp();
    expect(assessPriority(o, assessMatch(o, person({ country: "IN" }), TODAY), TODAY)).toBeNull();
  });

  test("commercial sponsorship cannot change eligibility, fit or private priority", () => {
    const plain = opp({ sponsored: false });
    const paid = opp({ sponsored: true });
    const a = assessMatch(plain, person(), TODAY);
    const b = assessMatch(paid, person(), TODAY);
    expect(b.eligibility).toEqual(a.eligibility);
    expect(b.fit).toEqual(a.fit);
    expect(assessPriority(paid, b, TODAY)).toEqual(assessPriority(plain, a, TODAY));
  });

  test("priority is deterministic and prefers confirmed evidence over review-needed evidence", () => {
    const confirmed = opp({ id: "confirmed", slug: "confirmed" });
    const stale = opp({ id: "stale", slug: "stale", verification: verification(field("confirmed", "2026-08-01")) });
    const a = assessPriority(confirmed, assessMatch(confirmed, person(), TODAY), TODAY)!;
    const b = assessPriority(stale, assessMatch(stale, person(), TODAY), TODAY)!;
    expect(a).toEqual(assessPriority(confirmed, assessMatch(confirmed, person(), TODAY), TODAY));
    expect(comparePriority(a, b)).toBeLessThan(0);
    expect(a.band).toBe("focus-first");
    expect(b.band).toBe("needs-review");
  });

  test("deadline risk is transparent and contributes only after eligibility/evidence tiers", () => {
    const soon = opp({ id: "soon", slug: "soon", deadline: future(5) });
    const later = opp({ id: "later", slug: "later", deadline: future(40) });
    const a = assessPriority(soon, assessMatch(soon, person(), TODAY), TODAY)!;
    const b = assessPriority(later, assessMatch(later, person(), TODAY), TODAY)!;
    expect(comparePriority(a, b)).toBeLessThan(0);
    expect(a.reasons.some((x) => /deadline is in 5 days/i.test(x))).toBe(true);
  });
});
