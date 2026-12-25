import { expect, test } from "@playwright/test";
import type { Opportunity, Requirement } from "../../src/data/types";
import type { Application, CvDoc, LetterDraft, VaultDoc } from "../../src/lib/store";
import { assessEligibility } from "../../src/lib/intel/eligibility";
import { assessMatch, fitLabel, matchRank } from "../../src/lib/intel/match";
import { assessReadiness, prepKind } from "../../src/lib/intel/readiness";
import { mentionsInterview } from "../../src/lib/intel/next-action";
import { explainMatch } from "../../src/lib/intel/why";
import { listingVerification, verificationState, verificationSummary } from "../../src/lib/intel/verification";
import { opportunityFacts } from "../../src/lib/intel/opportunity";
import { assessOpportunity, opportunityRadar } from "../../src/lib/intel/radar";
import { LEAD_DAYS } from "../../src/lib/intel/config";
import type { IntelProfile } from "../../src/lib/intel/profile";

/* ---------- fixtures (made up for tests only; never shown in the product) ---------- */

const TODAY = "2026-10-08";
const inDays = (n: number) => new Date(Date.parse(`${TODAY}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const req = (doc: string, status: Requirement["status"] = "confirmed"): Requirement => ({ doc, label: doc, status });
const freshCheck = { status: "confirmed" as const, checkedAt: TODAY, source: "https://example.org/award", method: "editorial" as const, evidence: "Checked for test" };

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
    deadline: inDays(60),
    badges: [],
    eligibility: { countries: ["NG", "GH"] },
    requirements: [],
    officialUrl: "https://example.org/award",
    lastVerified: TODAY,
    scamSignals: [],
    type: "scholarship",
    verification: {
      officialSource: freshCheck,
      applicationPortal: freshCheck,
      deadline: freshCheck,
      funding: freshCheck,
      eligibility: freshCheck,
      provider: freshCheck,
    },
    ...over,
  };
}
const person = (over: Partial<IntelProfile> = {}): IntelProfile => ({ country: "NG", level: "postgraduate", fields: ["engineering"], course: "Electrical Engineering", cgpa: null, goals: [], constraints: {}, ...over });
const doc = (type: string): VaultDoc => ({ id: `d-${type}`, name: `${type}.pdf`, type, size: 1, mime: "application/pdf", addedAt: 1 }) as VaultDoc;
const application = (over: Partial<Application> = {}): Application => ({ id: "app1", oppId: "test-award", status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null, ...over });
const noLetters: LetterDraft[] = [];

function slice(o: Opportunity, p: IntelProfile, vault: VaultDoc[] = [], app: Application | null = null, cv?: CvDoc) {
  return assessOpportunity(o, p, { vault, letters: noLetters, cv }, app, TODAY);
}

/* ---------- eligibility: the four states ---------- */

test.describe("eligibility states", () => {
  test("eligible: country and level both match", () => {
    expect(assessEligibility(opp(), person()).state).toBe("eligible");
  });
  test("likely: extra official conditions can't be checked from the profile", () => {
    const r = assessEligibility(opp({ eligibility: { countries: ["NG"], note: "Must have two years’ work experience" } }), person());
    expect(r.state).toBe("likely");
    expect(r.confidence).toBe("medium");
  });
  test("not eligible: needs evidence (a rule the profile clearly fails)", () => {
    expect(assessEligibility(opp(), person({ level: "undergraduate" })).state).toBe("not-eligible");
  });
  test("cannot tell: missing profile data is never a pass or a fail", () => {
    const r = assessEligibility(opp(), person({ country: "" }));
    expect(r.state).toBe("cannot-tell");
    expect(r.confidence).toBe("low");
  });
});

/* ---------- Match v2 ---------- */

test.describe("match v2 scenarios", () => {
  test("strong match: every known factor matches → 100, high confidence, the label is words not a number", () => {
    const m = assessMatch(opp(), person({ goals: ["scholarship"], constraints: { fullFundingOnly: true, destinations: ["GB"] } }));
    expect(m.score).toBe(100);
    expect(m.confidence).toBe("high");
    expect(fitLabel(m)).not.toMatch(/\d|%/);
  });

  test("weak match: eligible but field, goal, funding and destination don't fit → low, explained score", () => {
    const m = assessMatch(opp({ funding: "partial", type: "internship", country: "US" }), person({ fields: ["law"], goals: ["scholarship"], constraints: { fullFundingOnly: true, destinations: ["GB"] } }));
    // country 20 + level 20 earned of 20+20+20+15+10+5 = 90 known → 44
    expect(m.score).toBe(44);
    expect(m.factors.filter((f) => f.value === "mismatch").map((f) => f.key).sort()).toEqual(["destination", "field", "funding", "goal"]);
  });

  test("missing data: unknowns lower coverage and confidence, not the score; too little known → null", () => {
    const partial = assessMatch(opp(), person({ fields: [] }));
    expect(partial.score).toBe(100); // country + level known and matching
    expect(partial.coverage).toBeCloseTo(40 / 60);
    expect(partial.confidence).toBe("medium");
    expect(partial.missingProfile).toEqual(["field"]);
    const empty = assessMatch(opp(), person({ country: "", level: "", fields: [] }));
    expect(empty.score).toBeNull();
    expect(empty.confidence).toBe("low");
    expect(fitLabel(empty)).toBe("Fit needs more info");
  });

  test("conflicting constraints: preferences the listing contradicts show as mismatches, never hidden", () => {
    const m = assessMatch(opp({ funding: "partial", country: "US" }), person({ constraints: { fullFundingOnly: true, destinations: ["GB", "CA"] } }));
    expect(m.factors.find((f) => f.key === "funding")?.value).toBe("mismatch");
    expect(m.factors.find((f) => f.key === "destination")?.value).toBe("mismatch");
    expect(m.score).toBe(Math.round((100 * 60) / 75));
  });

  test("not eligible scores 0 and ranks below 'can't tell yet'; warnings are never scored", () => {
    const no = assessMatch(opp(), person({ country: "IN" }));
    const unknown = assessMatch(opp(), person({ country: "", level: "", fields: [] }));
    expect(no.score).toBe(0);
    expect(fitLabel(no)).toBe("Not eligible");
    expect(matchRank(no)).toBeLessThan(matchRank(unknown));
    expect(assessMatch(opp({ trust: "warning" }), person()).score).toBeNull();
  });

  test("deterministic: same inputs give the same output and inputs aren't mutated", () => {
    const o = opp({ requirements: [req("statement")] });
    const p = person({ goals: ["scholarship"] });
    const before = JSON.stringify([o, p]);
    expect(assessMatch(o, p)).toEqual(assessMatch(o, p));
    expect(JSON.stringify([o, p])).toBe(before);
  });
});

/* ---------- Why ---------- */

test.describe("why this opportunity", () => {
  test("strengths, concerns and unknowns come only from structured factors and rules", () => {
    const m = assessMatch(opp({ funding: "partial", eligibility: { countries: ["NG"], note: "Must be under 30" } }), person({ fields: [], constraints: { fullFundingOnly: true } }));
    const w = explainMatch(m);
    expect(w.strengths.map((r) => r.text)).toEqual(expect.arrayContaining(["Applicants with Nigeria nationality are eligible"]));
    expect(w.concerns.some((r) => /Not fully funded/.test(r.text))).toBe(true);
    expect(w.concerns.some((r) => /Must be under 30/.test(r.text))).toBe(true);
    expect(w.unknowns.some((r) => /field of study/.test(r.text))).toBe(true);
    const all = [...w.strengths, ...w.concerns, ...w.unknowns].map((r) => r.text);
    expect(new Set(all).size).toBe(all.length); // no duplicates
  });
});

/* ---------- readiness ---------- */

test.describe("readiness scenarios", () => {
  const reqs = [req("transcript"), req("passport"), req("english-test"), req("statement"), req("recommendation"), req("cv")];

  test("complete: everything covered → 100%", () => {
    const cv = { name: "A", roles: [{ id: "r", role: "Lead", org: "Club", dates: "", notes: "", bullets: ["x"] }], education: [], skills: "", awards: "" } as unknown as CvDoc;
    const a = application({ statement: { text: "Draft", savedAt: 1 } as Application["statement"], checklist: { recommendation: true } });
    const r = assessReadiness({ requirements: reqs, app: a, vault: [doc("transcript"), doc("passport"), doc("english-test")], letters: noLetters, cv });
    expect(r.pct).toBe(100);
    expect(r.byKind.academic).toEqual({ covered: 1, total: 1 });
    expect(r.byKind.language).toEqual({ covered: 1, total: 1 });
  });

  test("partially ready: documents vs writing vs references are told apart", () => {
    const r = assessReadiness({ requirements: reqs, vault: [doc("transcript"), doc("passport")], letters: noLetters });
    expect(r.pct).toBe(33);
    expect(r.byKind.document).toEqual({ covered: 1, total: 1 });
    expect(r.byKind.statement).toEqual({ covered: 0, total: 1 });
    expect(r.byKind.recommendation).toEqual({ covered: 0, total: 1 });
    expect(prepKind("english-test")).toBe("language");
    expect(prepKind("waec")).toBe("academic");
  });

  test("major gaps: nothing on hand → 0% and every item missing", () => {
    const r = assessReadiness({ requirements: reqs, vault: [], letters: noLetters });
    expect(r.pct).toBe(0);
    expect(r.missing).toHaveLength(6);
  });

  test("no usable list: no recorded requirements → null, not 100%", () => {
    expect(assessReadiness({ requirements: [], vault: [], letters: noLetters }).pct).toBeNull();
  });

  test("an unconfirmed requirement never counts as done until checked on the official page", () => {
    const r = assessReadiness({ requirements: [req("passport", "verify")], vault: [doc("passport")], letters: noLetters });
    expect(r.uncertain).toHaveLength(1);
    expect(r.pct).toBe(0);
  });
});

/* ---------- gaps ---------- */

test.describe("gap engine", () => {
  test("each gap has a category and a link into an existing tool", () => {
    const o = opp({ requirements: [req("transcript"), req("english-test"), req("statement"), req("recommendation"), req("cv"), req("passport", "verify")] });
    const s = slice(o, person({ fields: [] }), [doc("passport")]);
    const byId = Object.fromEntries(s.gaps.map((g) => [g.id, g]));
    expect(byId["prep:transcript"]?.category).toBe("academic");
    expect(byId["prep:transcript"]?.action?.href).toBe("/app/vault?add=transcript");
    expect(byId["prep:english-test"]?.category).toBe("language");
    expect(byId["prep:statement"]?.action).toMatchObject({ kind: "draft-statement", startApplication: true });
    expect(byId["prep:recommendation"]?.action?.href).toBe("/app/letters/new");
    expect(byId["prep:cv"]?.action?.href).toBe("/app/tools/cv");
    expect(byId["verify:passport"]).toMatchObject({ severity: "info", action: { kind: "verify-requirement", href: o.officialUrl, external: true } });
    expect(byId["profile:field"]).toMatchObject({ category: "profile", action: { href: "/onboarding" } });
  });

  test("blockers come first; not eligible and closed are blockers with a way out", () => {
    const g = slice(opp({ deadline: inDays(-1), requirements: [req("cv")] }), person({ country: "IN" })).gaps;
    expect(g[0]?.severity).toBe("blocker");
    expect(g.filter((x) => x.severity === "blocker").map((x) => x.id).sort()).toEqual(["deadline:closed", "elig:country"]);
    expect(g.find((x) => x.id === "elig:country")?.action?.kind).toBe("find-other");
  });

  test("deadline urgency and CGPA on another scale become explicit gaps", () => {
    const g = slice(opp({ deadline: inDays(5), minCgpa: { value: 3.5, scale: 4 }, requirements: [req("statement")] }), person({ cgpa: { value: 4.2, scale: 5 } })).gaps;
    expect(g.find((x) => x.id === "deadline:soon")?.label).toBe("Closes in 5 days");
    expect(g.find((x) => x.id === "elig:cgpa-scale")?.action?.href).toBe("/app/tools/cgpa");
  });
});

/* ---------- next best action ---------- */

test.describe("next best action", () => {
  const nba = (o: Opportunity, p: IntelProfile, vault: VaultDoc[] = [], app: Application | null = null) => slice(o, p, vault, app).next;

  test("incomplete profile: can't confirm eligibility → complete the profile first", () => {
    const n = nba(opp({ requirements: [req("statement")] }), person({ level: "" }));
    expect(n?.action.kind).toBe("complete-profile");
    expect(n?.reason).toMatch(/level of study/);
  });

  test("slowest step first: a referee is asked before the statement is drafted", () => {
    const n = nba(opp({ requirements: [req("statement"), req("recommendation"), req("cv")] }), person());
    expect(n?.action.kind).toBe("request-recommendation");
    expect(n?.urgent).toBe(false);
  });

  test("urgent deadline: fewer days left than the step's lead time is flagged urgent", () => {
    const n = nba(opp({ deadline: inDays(LEAD_DAYS.recommendation - 2), requirements: [req("recommendation")] }), person());
    expect(n?.urgent).toBe(true);
    expect(n?.reason).toMatch(/^Closes in 5 days\./);
  });

  test("missing evidence: listed-but-unconfirmed requirement → verify it on the official page", () => {
    const n = nba(opp({ requirements: [req("passport", "verify")] }), person(), [doc("passport")]);
    expect(n?.action).toMatchObject({ kind: "verify-requirement", label: "Verify this requirement", external: true });
  });

  test("ready to apply: nothing missing → start the application, then apply now once started", () => {
    const o = opp({ requirements: [req("passport")] });
    expect(nba(o, person(), [doc("passport")])?.action.kind).toBe("start-application");
    expect(nba(o, person(), [doc("passport")], application())?.action).toMatchObject({ kind: "apply-now", href: "/app/applications/app1" });
  });

  test("submitted: interview practice only when the official process mentions an interview", () => {
    const withInterview = opp({ article: { howToApply: ["Attend a finalist interview (February–March)"], insight: { commonMistake: "", typicalTimeline: "" } } as unknown as Opportunity["article"] });
    expect(mentionsInterview(withInterview)).toBe(true);
    expect(nba(withInterview, person(), [], application({ status: "submitted" }))?.action.kind).toBe("practice-interview");
    expect(nba(opp(), person(), [], application({ status: "submitted" }))?.action.kind).toBe("track-application");
  });

  test("closed or not eligible → find others; flagged listings get no action", () => {
    expect(nba(opp({ deadline: inDays(-3) }), person())?.action.kind).toBe("find-other");
    expect(nba(opp(), person({ country: "IN" }))?.reason).toMatch(/India/);
    expect(nba(opp({ trust: "warning" }), person())).toBeNull();
  });
});

/* ---------- verification ---------- */

test.describe("verification states", () => {
  const check = (status: "confirmed" | "changed" | "unconfirmed" | "unchecked", daysAgo?: number) => ({ status, ...(daysAgo === undefined ? {} : { checkedAt: inDays(-daysAgo) }) });
  const state = (c: ReturnType<typeof check>) => verificationState(verificationSummary({ verification: { officialSource: c } as never }, TODAY)[0]!);

  test("current: confirmed within the fresh window → verified", () => expect(state(check("confirmed", 3))).toBe("verified"));
  test("stale: confirmed long ago → needs re-check", () => expect(state(check("confirmed", 60))).toBe("needs-recheck"));
  test("recently checked but not confirmed → recently-checked", () => expect(state(check("unconfirmed", 2))).toBe("recently-checked"));
  test("unknown: never checked", () => expect(state(check("unchecked"))).toBe("unknown"));
  test("conflicting: the official page changed", () => expect(state(check("changed", 1))).toBe("conflicting"));

  test("a listing is verified only when official source, deadline and eligibility are all fresh and confirmed", () => {
    const fresh = { status: "confirmed" as const, checkedAt: TODAY };
    const v = { officialSource: fresh, deadline: fresh, eligibility: fresh, funding: { status: "unchecked" as const }, provider: fresh, applicationPortal: { status: "unchecked" as const } };
    expect(listingVerification({ trust: "verified", verification: v }, TODAY).state).toBe("verified");
    expect(listingVerification({ trust: "verified", verification: { ...v, deadline: { status: "changed", checkedAt: TODAY } } }, TODAY).state).toBe("conflicting");
    expect(listingVerification({ trust: "verified", verification: { ...v, eligibility: { status: "confirmed", checkedAt: inDays(-40) } } }, TODAY).state).toBe("needs-recheck");
    // An official URL alone (no recorded checks) is never "verified".
    expect(listingVerification({ trust: "verified", verification: undefined }, TODAY).state).toBe("unknown");
  });
});

/* ---------- global facts and the radar ---------- */

test.describe("radar", () => {
  test("facts keep unknowns explicit for any host country", () => {
    const f = opportunityFacts(opp({ country: "XX", eligibility: { countries: [] }, type: "other" }), TODAY);
    expect(f).toMatchObject({ destination: null, openTo: "unknown", type: "unknown", lifecycle: "open" });
  });

  test("ranks by M7 private priority and leaves out confirmed-ineligible, closed, hidden and flagged listings", () => {
    const list = [
      opp({ id: "a", fields: ["law"] }),
      opp({ id: "b" }),
      opp({ id: "c", eligibility: { countries: ["IN"] } }),
      opp({ id: "d", deadline: inDays(-1) }),
      opp({ id: "e", trust: "warning" }),
      opp({ id: "f" }),
      opp({ id: "g", levels: [], eligibility: { countries: [] } }),
      opp({ id: "h", levels: [] }),
    ];
    const r = opportunityRadar({ opportunities: list, profile: person(), assets: { vault: [], letters: noLetters }, applications: [], hidden: ["f"], today: TODAY });
    expect(r.map((x) => x.o.id)).toEqual(["b", "a", "g", "h"]);
    expect(r.find((x) => x.o.id === "g")?.match.score).toBeNull();
    expect(r.find((x) => x.o.id === "h")?.match).toMatchObject({ score: 100, confidence: "medium", eligibility: { state: "likely", basis: "listing-review" } });
    expect(r.find((x) => x.o.id === "b")?.priority?.band).toBe("focus-first");
    expect(r.find((x) => x.o.id === "g")?.priority?.band).toBe("needs-review");
  });

  test("the full slice for one opportunity is traceable end to end", () => {
    const s = slice(opp({ requirements: [req("transcript"), req("statement")], deadline: inDays(18) }), person({ goals: ["scholarship"], constraints: { fullFundingOnly: true } }), [doc("transcript")]);
    expect(s.match.eligibility).toMatchObject({ state: "eligible", basis: "confirmed", evidenceState: "verified" });
    expect(s.match.fit.band).toBe("strong");
    expect(s.priority?.band).toBe("focus-first");
    expect(s.why.strengths.length).toBeGreaterThanOrEqual(4);
    expect(s.readiness.pct).toBe(50);
    expect(s.gaps.map((g) => g.id)).toEqual(["prep:statement"]);
    expect(s.next?.action).toMatchObject({ kind: "draft-statement", startApplication: true });
    expect(s.daysLeft).toBe(18);
  });
});
