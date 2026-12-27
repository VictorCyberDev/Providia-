import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "../../src/lib/store";
import { assessEligibility } from "../../src/lib/intel/eligibility";
import { assessMatch } from "../../src/lib/intel/match";
import { assessReadiness } from "../../src/lib/intel/readiness";
import { fieldState, isProvidiaVerified, lifecycle, verificationSummary } from "../../src/lib/intel/verification";
import { MATCH_WEIGHTS } from "../../src/lib/intel/config";
import type { IntelProfile } from "../../src/lib/intel/profile";

/* ---------- fixtures (made up for tests only; not shown anywhere in the product) ---------- */

function opp(over: Partial<Opportunity> = {}): Opportunity {
  return {
    id: "test-award",
    slug: "test-award",
    title: "Test Award 2027",
    shortTitle: "Test Award",
    summary: "",
    provider: "Test Foundation",
    trust: "verified",
    country: "GB",
    continent: "europe",
    levels: ["postgraduate"],
    fields: ["engineering"],
    funding: "full",
    amountText: "",
    deadline: "2027-01-31",
    badges: [],
    eligibility: { countries: ["NG", "GH"] },
    requirements: [],
    officialUrl: "https://example.org/award",
    lastVerified: "2026-10-01",
    scamSignals: [],
    ...over,
  };
}

function person(over: Partial<IntelProfile> = {}): IntelProfile {
  return { country: "NG", level: "postgraduate", fields: ["engineering"], course: "Electrical Engineering", cgpa: null, goals: [], constraints: {}, ...over };
}

/* ---------- eligibility ---------- */

test.describe("eligibility", () => {
  test("eligible when country and level both match the official listing", () => {
    const r = assessEligibility(opp(), person());
    expect(r.state).toBe("eligible");
    expect(r.confidence).toBe("high");
    expect(r.rules.every((x) => x.state === "eligible")).toBe(true);
  });

  test("not eligible only with evidence: listed countries exclude the student's", () => {
    const r = assessEligibility(opp(), person({ country: "IN" }));
    expect(r.state).toBe("not-eligible");
    expect(r.rules.find((x) => x.dimension === "country")?.reason).toMatch(/The nationality criteria do not include India/);
  });

  test("nationality and residence are checked as separate eligibility dimensions", () => {
    const r = assessEligibility(
      opp({ eligibility: { countries: ["NG"], nationalities: ["NG"], residencies: ["GH"] } }),
      person({ country: "GH", nationalityCountry: "NG", residenceCountry: "GH" }),
    );
    expect(r.rules.find((rule) => rule.dimension === "country")?.state).toBe("eligible");
    expect(r.rules.find((rule) => rule.dimension === "residency")?.state).toBe("eligible");
    expect(r.state).toBe("eligible");
  });

  test("residence in an eligible country does not substitute for nationality", () => {
    const r = assessEligibility(
      opp({ eligibility: { countries: ["GH"] } }),
      person({ country: "GH", nationalityCountry: "NG", residenceCountry: "GH" }),
    );
    expect(r.rules.find((rule) => rule.dimension === "country")?.state).toBe("not-eligible");
    expect(r.state).toBe("not-eligible");
  });

  test("nationality is never inferred from the country of residence", () => {
    const r = assessEligibility(
      opp({ eligibility: { countries: ["NG"] } }),
      person({ country: "NG", nationalityCountry: "", residenceCountry: "NG" }),
    );
    expect(r.rules.find((rule) => rule.dimension === "country")?.state).toBe("cannot-tell");
    expect(r.state).toBe("cannot-tell");
  });

  test("regional residency rules use the residence field, not nationality", () => {
    const r = assessEligibility(
      opp({ eligibility: { countries: "any", scope: "region_restricted", regions: ["Residents of an African country"] } }),
      person({ country: "NG", nationalityCountry: "IN", residenceCountry: "NG" }),
    );
    expect(r.rules.find((rule) => rule.dimension === "residency")?.state).toBe("eligible");
  });

  test("generic regional eligibility is evaluated against nationality when residence is not specified", () => {
    const r = assessEligibility(
      opp({ eligibility: { countries: [], scope: "region_restricted", regions: ["African countries"], note: "Applicants must be nationals of an African country." } }),
      person({ country: "US", nationalityCountry: "NG", residenceCountry: "US" }),
    );
    expect(r.rules.find((rule) => rule.dimension === "country")?.state).toBe("eligible");
    expect(r.rules.some((rule) => rule.dimension === "residency")).toBe(false);
  });

  test("missing profile data is 'cannot tell', never a pass or a fail", () => {
    const r = assessEligibility(opp(), person({ country: "", level: "" }));
    expect(r.state).toBe("cannot-tell");
    expect(r.confidence).toBe("low");
  });

  test("open to any country is eligible whatever the student's country", () => {
    expect(assessEligibility(opp({ eligibility: { countries: "any" } }), person({ country: "BR" })).state).toBe("eligible");
  });

  test("an official listing with no country list can't be judged", () => {
    expect(assessEligibility(opp({ eligibility: { countries: [] } }), person()).state).toBe("cannot-tell");
  });

  test("CGPA on a different scale is 'cannot tell' (conflicting data), not a fail", () => {
    const r = assessEligibility(opp({ minCgpa: { value: 3.5, scale: 4 } }), person({ cgpa: { value: 4.2, scale: 5 } }));
    expect(r.rules.find((x) => x.dimension === "cgpa")?.state).toBe("cannot-tell");
    expect(r.state).toBe("likely");
  });

  test("CGPA below the official minimum is not eligible; at or above is eligible", () => {
    expect(assessEligibility(opp({ minCgpa: { value: 3.5, scale: 5 } }), person({ cgpa: { value: 3.2, scale: 5 } })).state).toBe("not-eligible");
    expect(assessEligibility(opp({ minCgpa: { value: 3.5, scale: 5 } }), person({ cgpa: { value: 3.5, scale: 5 } })).state).toBe("eligible");
  });

  test("extra conditions on the official page cap the result at 'likely'", () => {
    const r = assessEligibility(opp({ eligibility: { countries: ["NG"], note: "Must be under 30" } }), person());
    expect(r.state).toBe("likely");
    expect(r.rules.at(-1)?.reason).toContain("Must be under 30");
  });
});

/* ---------- match ---------- */

test.describe("match v2", () => {
  test("exact match on every applicable factor scores 100 with full coverage", () => {
    const m = assessMatch(opp(), person({ goals: ["scholarship"], constraints: { fullFundingOnly: true, destinations: ["GB"] } }));
    // type isn't set on the fixture → goal is unknown; set it for an exact match
    const exact = assessMatch(opp({ type: "scholarship" }), person({ goals: ["scholarship"], constraints: { fullFundingOnly: true, destinations: ["GB"] } }));
    expect(exact.score).toBe(100);
    expect(exact.coverage).toBe(1);
    expect(m.factors.find((f) => f.key === "goal")?.value).toBe("unknown");
  });

  test("not eligible scores 0, whatever the other factors say", () => {
    const m = assessMatch(opp(), person({ country: "IN" }));
    expect(m.eligibility.state).toBe("not-eligible");
    expect(m.score).toBe(0);
  });

  test("partial match: field mismatch lowers the score by exactly its weight share", () => {
    const m = assessMatch(opp({ fields: ["law"] }), person());
    const known = MATCH_WEIGHTS.country + MATCH_WEIGHTS.level + MATCH_WEIGHTS.field;
    expect(m.score).toBe(Math.round((100 * (MATCH_WEIGHTS.country + MATCH_WEIGHTS.level)) / known));
    expect(m.factors.find((f) => f.key === "field")?.reason).toMatch(/your field isn’t listed/);
  });

  test("unknown factors lower coverage, not the score", () => {
    const m = assessMatch(opp(), person({ fields: [] }));
    expect(m.factors.find((f) => f.key === "field")?.value).toBe("unknown");
    expect(m.score).toBe(100);
    expect(m.coverage).toBeCloseTo((MATCH_WEIGHTS.country + MATCH_WEIGHTS.level) / (MATCH_WEIGHTS.country + MATCH_WEIGHTS.level + MATCH_WEIGHTS.field));
    expect(m.missingProfile).toContain("field");
  });

  test("an empty profile can't be estimated: score is null ('Can't tell yet')", () => {
    const m = assessMatch(opp(), person({ country: "", level: "", fields: [] }));
    expect(m.score).toBeNull();
    expect(m.eligibility.state).toBe("cannot-tell");
  });

  test("factors that don't apply (no goals, no constraints) aren't counted for or against", () => {
    const m = assessMatch(opp(), person());
    expect(m.factors.map((f) => f.key).sort()).toEqual(["country", "field", "level"]);
  });

  test("multiple constraints: full-funding-only and destination both apply", () => {
    const m = assessMatch(opp({ funding: "partial", country: "DE" }), person({ constraints: { fullFundingOnly: true, destinations: ["GB", "CA"] } }));
    expect(m.factors.find((f) => f.key === "funding")?.value).toBe("mismatch");
    expect(m.factors.find((f) => f.key === "destination")?.value).toBe("mismatch");
    expect(m.score).toBeLessThan(100);
  });

  test("flagged (warning) listings are never scored", () => {
    expect(assessMatch(opp({ trust: "warning" }), person()).score).toBeNull();
  });

  test("every factor carries a reason and a source", () => {
    for (const f of assessMatch(opp({ minCgpa: { value: 3, scale: 5 } }), person({ cgpa: { value: 4, scale: 5 }, goals: ["fellowship"] })).factors) {
      expect(f.reason.length).toBeGreaterThan(5);
      expect(["your-profile", "official-source", "providia"]).toContain(f.source);
    }
  });
});

/* ---------- readiness ---------- */

const vaultDoc = (type: string): VaultDoc => ({ id: `v-${type}`, name: type, type, size: 1, mime: "application/pdf", addedAt: 0, usedIn: [] });
const app = (over: Partial<Application> = {}): Application => ({ id: "app1", oppId: "test-award", status: "in-progress", createdAt: 0, updatedAt: 0, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null, ...over });
const letter = (over: Partial<LetterDraft> = {}): LetterDraft => ({ id: "l1", template: "academic", refereeName: "Dr A", refereeEmail: "", answers: [], text: "", versions: [], share: null, ...over });
const cv: CvDoc = { name: "Ada", email: "", phone: "", location: "", summary: "", education: [], roles: [{ id: "r1", role: "President", org: "Club", dates: "", notes: "", bullets: ["Led 12 volunteers"] }], awards: "", skills: "", languages: "", updatedAt: 0 };

test.describe("readiness", () => {
  const reqs = [
    { doc: "transcript", label: "Transcript", status: "confirmed" as const },
    { doc: "cv", label: "CV", status: "confirmed" as const },
    { doc: "recommendation", label: "Reference", status: "confirmed" as const },
    { doc: "statement", label: "Statement", status: "confirmed" as const },
  ];

  test("works before an application exists: Vault and CV builder count", () => {
    const r = assessReadiness({ requirements: reqs, vault: [vaultDoc("transcript")], letters: [], cv });
    expect(r.covered).toBe(2);
    expect(r.pct).toBe(50);
    expect(r.items.find((i) => i.doc === "cv")?.via).toBe("cv-builder");
    expect(r.missing.map((m) => m.doc)).toEqual(["recommendation", "statement"]);
  });

  test("letters with a referee and started statements are in progress, not done", () => {
    const a = app({ letterIds: ["l1"], statement: { text: "Draft", answers: [], savedAt: null } as unknown as Application["statement"] });
    const r = assessReadiness({ requirements: reqs, app: a, vault: [], letters: [letter({ text: "Dear…", share: { link: "x", expiresAt: 0, canEdit: true, status: "opened", revoked: false } })] });
    expect(r.inProgress.map((i) => i.doc).sort()).toEqual(["recommendation", "statement"]);
    expect(r.covered).toBe(0);
  });

  test("a signed letter and a saved statement are covered", () => {
    const a = app({ letterIds: ["l1"], statement: { text: "Final", answers: [], savedAt: 1 } as unknown as Application["statement"] });
    const r = assessReadiness({ requirements: reqs, app: a, vault: [vaultDoc("transcript"), vaultDoc("cv")], letters: [letter({ share: { link: "x", expiresAt: 0, canEdit: true, status: "signed", revoked: false } })] });
    expect(r.pct).toBe(100);
  });

  test("'check the official page' items never count as complete until confirmed", () => {
    const req = [{ doc: "english-test", label: "English test", status: "verify" as const }];
    const before = assessReadiness({ requirements: req, vault: [vaultDoc("english-test")], letters: [] });
    expect(before.items[0]!.status).toBe("uncertain");
    expect(before.pct).toBe(0);
    const after = assessReadiness({ requirements: req, app: app({ checklist: { "verify:english-test": true } }), vault: [vaultDoc("english-test")], letters: [] });
    expect(after.pct).toBe(100);
  });

  test("no recorded requirements gives null, not 100%", () => {
    expect(assessReadiness({ requirements: [], vault: [], letters: [] }).pct).toBeNull();
  });
});

/* ---------- verification ---------- */

test.describe("verification", () => {
  const today = "2026-10-08";
  const check = (status: "confirmed" | "changed" | "unconfirmed", checkedAt: string) => ({ status, checkedAt, method: "recheck" as const });

  test("fresh confirmed checks are verified; old ones are stale", () => {
    expect(fieldState(check("confirmed", "2026-10-01"), today).state).toBe("verified");
    expect(fieldState(check("confirmed", "2026-08-01"), today).state).toBe("stale");
  });

  test("changed and unchecked are shown as such", () => {
    expect(fieldState(check("changed", "2026-10-07"), today).state).toBe("changed");
    expect(fieldState(undefined, today).state).toBe("unchecked");
  });

  test("Providia Verified needs fresh official source, deadline and eligibility checks", () => {
    const v = { officialSource: check("confirmed", "2026-10-05"), deadline: check("confirmed", "2026-10-05"), eligibility: check("confirmed", "2026-10-05") };
    expect(isProvidiaVerified({ trust: "verified", verification: v as never }, today)).toBe(true);
    expect(isProvidiaVerified({ trust: "verified", verification: { ...v, deadline: check("changed", "2026-10-07") } as never }, today)).toBe(false);
    expect(isProvidiaVerified({ trust: "verified", verification: undefined }, today)).toBe(false);
    expect(verificationSummary({ verification: undefined }, today).every((f) => f.state === "unchecked")).toBe(true);
  });

  test("lifecycle: upcoming, open, closing soon, closed", () => {
    expect(lifecycle({ opens: "2026-11-01", deadline: "2027-01-01" }, today)).toBe("upcoming");
    expect(lifecycle({ deadline: "2027-01-01" }, today)).toBe("open");
    expect(lifecycle({ deadline: "2026-10-15" }, today)).toBe("closing-soon");
    expect(lifecycle({ deadline: "2026-10-01" }, today)).toBe("closed");
  });
});
