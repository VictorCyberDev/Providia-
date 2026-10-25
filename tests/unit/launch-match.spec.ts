import { expect, test } from "@playwright/test";
import type { RequiredLevel } from "../../src/domain/launch";
import { assessCareerMatch, assessQualification, careerLifecycle, careerRules, compareMatches, emptyFacts, emptyRequirements, isOpenState, parseCareerBlock, toCareerOpportunity, type CareerRequirements } from "../../src/domain/launch";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import { opp, career, profile, intel, levelEv, known, TODAY } from "./launch-fixture";

const skills = (...s: Array<[string, "hard" | "preferred", string]>) => known(s.map(([skill, strength, level]) => ({ skill, strength, level: level as RequiredLevel })));
const PY = "ai.python-for-ai";
const API = "ai.api-and-json-handling";
const SO = "ai.structured-outputs";

const FORBIDDEN = /probab|chance|likelihood|odds|hire_?score|hiring_?score|admit_?score|selection_?score|acceptance_?rate|percent_?chance/i;
function keysOf(x: unknown, out: string[] = []): string[] {
  if (Array.isArray(x)) x.forEach((v) => keysOf(v, out));
  else if (x && typeof x === "object") {
    for (const [k, v] of Object.entries(x)) {
      out.push(k);
      keysOf(v, out);
    }
  }
  return out;
}

test.describe("career opportunity model", () => {
  test("a career block is parsed strictly: bad fields become unknown and are reported, nothing is repaired", () => {
    const p = parseCareerBlock({
      roleIds: ["ai-automation-specialist"],
      skills: skills([PY, "hard", "assessed"]),
      workAuthorization: { state: "known", value: { mode: "restricted", countries: ["ng"] } },
      location: { state: "known", value: { mode: "on_site" } },
      experience: { state: "known", value: { minMonths: -3 } },
      compensation: { state: "known", value: { paid: "yes" } },
      languages: "english",
    });
    expect(p.present).toBe(true);
    expect(p.value.skills.state).toBe("known");
    for (const f of ["workAuthorization", "location", "experience", "compensation", "languages"] as const) expect(p.value[f].state).toBe("unknown");
    expect(p.errors.length).toBe(5);
    expect(parseCareerBlock(undefined).present).toBe(false);
    expect(parseCareerBlock("nope").errors.length).toBe(1);
  });

  test("skill requirements must name registry skills when a registry is supplied", () => {
    const all = new Set(FRAMEWORKS.flatMap((f) => f.skills.map((s) => s.id)));
    const bad = parseCareerBlock({ skills: skills(["ai.not-a-skill", "hard", "assessed"]) }, { knownSkills: all });
    expect(bad.value.skills.state).toBe("unknown");
    expect(bad.errors[0]).toContain("not in the career registry");
    const good = parseCareerBlock({ skills: skills([PY, "hard", "assessed"]) }, { knownSkills: all });
    expect(good.value.skills.state).toBe("known");
  });

  test("new kinds are recognised and a non-career kind is not a career opportunity", () => {
    expect(toCareerOpportunity(opp({ id: "a", title: "Software Apprenticeship 2027", type: undefined }))?.kind).toBe("apprenticeship");
    expect(toCareerOpportunity(opp({ id: "b", type: "internship" }))?.kind).toBe("internship");
    expect(toCareerOpportunity(opp({ id: "j", domain: { providerId: "provider:x", providerSlug: "x", programmeId: "programme:x:j", programmeSlug: "j", cycleId: "cycle:j", cycleKey: "one-off:j", kind: "job", legacySlug: "j" } }))?.kind).toBe("job");
    expect(toCareerOpportunity(opp({ id: "s", type: "scholarship", title: "Test Scholarship 2027" }))).toBeNull();
  });
});

test.describe("lifecycle: expired is never open", () => {
  test("a passed closing date is closed even when the listing is freshly verified", () => {
    const o = opp({ id: "x", deadline: "2026-10-01", lastVerified: TODAY });
    expect(careerLifecycle(o, TODAY)).toBe("closed");
    expect(isOpenState(careerLifecycle(o, TODAY))).toBe(false);
  });
  test("with no stated closing date, openness needs a recent check; otherwise it is unverified, not open", () => {
    expect(careerLifecycle(opp({ id: "x", deadline: "", lastVerified: TODAY }), TODAY)).toBe("open-unconfirmed");
    expect(careerLifecycle(opp({ id: "x", deadline: "", lastVerified: "2026-08-01" }), TODAY)).toBe("unverified");
    expect(careerLifecycle(opp({ id: "x", deadline: "", lastVerified: undefined as unknown as string }), TODAY)).toBe("unverified");
    expect(isOpenState("unverified")).toBe(false);
  });
  test("not yet open and flagged listings are not open either", () => {
    expect(isOpenState(careerLifecycle(opp({ id: "x", opens: "2027-01-10" }), TODAY))).toBe(false);
    expect(isOpenState(careerLifecycle(opp({ id: "x", trust: "warning" }), TODAY))).toBe(false);
  });
  test("a closed opportunity lands in the not-open bucket with no priority, whatever the learner's skills", () => {
    const c = career({ id: "closed", deadline: "2026-09-01", career: { skills: skills([PY, "hard", "learning"]) } });
    const m = assessCareerMatch({ c, profile: profile({ evidence: [levelEv.assessed(PY)] }), today: TODAY });
    expect(m.lifecycle.open).toBe(false);
    expect(m.bucket).toBe("not-open");
    expect(m.priority).toBeNull();
  });
  test("no stated closing date: priority says so and never invents days left", () => {
    const c = career({ id: "rolling", deadline: "", lastVerified: TODAY });
    const m = assessCareerMatch({ c, profile: profile(), today: TODAY });
    expect(m.lifecycle.state).toBe("open-unconfirmed");
    expect(m.priority?.daysLeft).toBeNull();
    expect(m.priority?.band).toBe("need-more-information");
    expect(m.priority?.reasons.join(" ")).toContain("No closing date is stated");
  });
});

test.describe("qualification is skills against evidence, kept apart from eligibility", () => {
  const req = (list: Array<[string, "hard" | "preferred", string]>): CareerRequirements => ({ ...emptyRequirements(), skills: skills(...list) });
  test("met, almost (real evidence within one level), not yet, and a claim does not count as progress", () => {
    const q = (list: Array<[string, "hard" | "preferred", string]>, evidence: Parameters<typeof levelEv.assessed>[0][] = []) => assessQualification(req(list), evidence.map((s) => levelEv.assessed(s)));
    expect(q([[PY, "hard", "assessed"]], [PY]).state).toBe("qualified");
    // practised against assessed = one level short with real evidence
    expect(assessQualification(req([[PY, "hard", "assessed"]]), [levelEv.practised(PY)]).state).toBe("almost");
    // learning against assessed = two levels short
    expect(assessQualification(req([[PY, "hard", "assessed"]]), [levelEv.learning(PY)]).state).toBe("not-yet");
    // a self-declaration never moves you toward "almost"
    const claimed = assessQualification(req([[PY, "hard", "practised"]]), [levelEv.exposed(PY)]);
    expect(claimed.state).toBe("not-yet");
    expect(claimed.hard[0]!.status).toBe("claimed-only");
    expect(q([[PY, "hard", "assessed"]]).hard[0]!.status).toBe("no-evidence");
  });
  test("preferred skills are reported but never block qualification", () => {
    const r = assessQualification(req([[PY, "hard", "assessed"], [SO, "preferred", "demonstrated"]]), [levelEv.assessed(PY)]);
    expect(r.state).toBe("qualified");
    expect(r.preferred[0]!.status).toBe("no-evidence");
  });
  test("one unmet must-have among several keeps the result below qualified and explains which", () => {
    const r = assessQualification(req([[PY, "hard", "assessed"], [API, "hard", "assessed"]]), [levelEv.assessed(PY)], (id) => id.toUpperCase());
    expect(r.state).toBe("not-yet");
    expect(r.reasons.some((t) => t.startsWith(API.toUpperCase()))).toBe(true);
  });
  test("skills not stated is UNKNOWN qualification, never qualified, even for a learner with every skill", () => {
    const c = career({ id: "plain" });
    const m = assessCareerMatch({ c, profile: profile({ evidence: [levelEv.demonstrated(PY)] }), today: TODAY });
    expect(m.qualification.state).toBe("unknown");
    expect(m.qualification.stated).toBe(false);
    expect(m.bucket).toBe("requirements-unknown");
    expect(m.demonstrated.hardTotal).toBeNull();
  });
  test("the dimensions are independent: qualified but not eligible, eligible but not qualified", () => {
    const blocked = career({ id: "blocked", career: { skills: skills([PY, "hard", "assessed"]), workAuthorization: known({ mode: "restricted", countries: ["GB"] }) } });
    const m1 = assessCareerMatch({ c: blocked, profile: profile({ evidence: [levelEv.assessed(PY)], facts: { ...emptyFacts(), rightToWork: ["NG"] } }), today: TODAY });
    expect(m1.qualification.state).toBe("qualified");
    expect(m1.eligibility.state).toBe("not-eligible");
    expect(m1.bucket).toBe("not-eligible");
    const open = career({ id: "open", career: { skills: skills([PY, "hard", "assessed"]), workAuthorization: known({ mode: "unrestricted", countries: [] }) } });
    const m2 = assessCareerMatch({ c: open, profile: profile(), today: TODAY });
    expect(m2.qualification.state).toBe("not-yet");
    expect(m2.eligibility.rules.find((r) => r.dimension === "work-authorization")?.state).toBe("eligible");
  });
  test("demonstrated skills are reported separately from qualification", () => {
    const c = career({ id: "d", career: { skills: skills([PY, "hard", "practised"], [API, "preferred", "assessed"]) } });
    const m = assessCareerMatch({ c, profile: profile({ evidence: [levelEv.demonstrated(PY), levelEv.assessed(API)] }), today: TODAY, skillName: (id) => id });
    expect(m.demonstrated.skills.map((s) => s.skill)).toEqual([PY]);
    expect(m.demonstrated.hardDemonstrated).toBe(1);
    expect(m.qualification.state).toBe("qualified");
  });
});

test.describe("eligibility hard requirements (tri-state, unknown preserved)", () => {
  const rules = (r: Partial<CareerRequirements>, p = profile()) => careerRules({ ...emptyRequirements(), ...r }, p);
  const state = (rs: ReturnType<typeof rules>, d: string) => rs.find((x) => x.dimension === d)!;

  test("nothing stated means unknown (cannot-tell, source official), never eligible", () => {
    const rs = rules({});
    for (const d of ["work-authorization", "location", "language", "degree", "experience"]) {
      expect(state(rs, d).state).toBe("cannot-tell");
      expect(state(rs, d).source).toBe("official-source");
    }
  });
  test("work authorization: restricted needs the learner to say; matches; mismatches", () => {
    const wa = known({ mode: "restricted" as const, countries: ["GB", "IE"] });
    expect(state(rules({ workAuthorization: wa }), "work-authorization")).toMatchObject({ state: "cannot-tell", source: "your-profile" });
    expect(state(rules({ workAuthorization: wa }, profile({ facts: { ...emptyFacts(), rightToWork: ["IE"] } })), "work-authorization").state).toBe("eligible");
    expect(state(rules({ workAuthorization: wa }, profile({ facts: { ...emptyFacts(), rightToWork: [] } })), "work-authorization").state).toBe("not-eligible");
    expect(state(rules({ workAuthorization: known({ mode: "sponsorship_offered" as const, countries: [] }) }), "work-authorization").state).toBe("eligible");
  });
  test("location: on-site country, relocation, remote with and without restrictions", () => {
    const onsite = known({ mode: "on_site" as const, countries: ["KE"] });
    expect(state(rules({ location: onsite }, profile({ intel: intel({ country: "KE" }) })), "location").state).toBe("eligible");
    expect(state(rules({ location: onsite }), "location").state).toBe("cannot-tell");
    expect(state(rules({ location: onsite }, profile({ facts: { ...emptyFacts(), willingToRelocate: true } })), "location").state).toBe("eligible");
    expect(state(rules({ location: onsite }, profile({ facts: { ...emptyFacts(), willingToRelocate: false } })), "location").state).toBe("not-eligible");
    expect(state(rules({ location: known({ mode: "remote" as const, countries: [] }) }, profile({ intel: intel({ country: "" }) })), "location").state).toBe("eligible");
    expect(state(rules({ location: known({ mode: "remote" as const, countries: ["US"] }) }), "location").state).toBe("not-eligible");
  });
  test("language: unknown profile, level unknown, too low, enough", () => {
    const need = known([{ language: "fr", level: "professional" as const }]);
    expect(state(rules({ languages: need }), "language")).toMatchObject({ state: "cannot-tell", source: "your-profile" });
    const withLang = (l: { language: string; level?: "basic" | "conversational" | "professional" | "fluent" | "native" }) => profile({ facts: { ...emptyFacts(), languages: [l] } });
    expect(state(rules({ languages: need }, withLang({ language: "fr" })), "language").state).toBe("cannot-tell");
    expect(state(rules({ languages: need }, withLang({ language: "fr", level: "basic" })), "language").state).toBe("not-eligible");
    expect(state(rules({ languages: need }, withLang({ language: "fr", level: "native" })), "language").state).toBe("eligible");
    expect(state(rules({ languages: need }, withLang({ language: "en", level: "native" })), "language").state).toBe("not-eligible");
  });
  test("degree: study level is not a completed degree; enrolled_or_completed accepts being enrolled", () => {
    const completed = known({ minLevel: "undergraduate" as const, status: "completed" as const });
    const either = known({ minLevel: "undergraduate" as const, status: "enrolled_or_completed" as const });
    const enrolled = profile({ intel: intel({ level: "undergraduate" }) });
    expect(state(rules({ degree: completed }, enrolled), "degree").state).toBe("cannot-tell");
    expect(state(rules({ degree: either }, enrolled), "degree").state).toBe("eligible");
    expect(state(rules({ degree: completed }, profile({ facts: { ...emptyFacts(), completedDegree: "undergraduate" } })), "degree").state).toBe("eligible");
    expect(state(rules({ degree: completed }, profile({ facts: { ...emptyFacts(), completedDegree: "none" } })), "degree").state).toBe("not-eligible");
    expect(state(rules({ degree: known({ minLevel: "none" as const, status: "completed" as const }) }), "degree").state).toBe("eligible");
  });
  test("experience: unknown, enough, not enough, none required", () => {
    const need = known({ minMonths: 12 });
    expect(state(rules({ experience: need }), "experience").state).toBe("cannot-tell");
    expect(state(rules({ experience: need }, profile({ facts: { ...emptyFacts(), experienceMonths: 18 } })), "experience").state).toBe("eligible");
    expect(state(rules({ experience: need }, profile({ facts: { ...emptyFacts(), experienceMonths: 3 } })), "experience").state).toBe("not-eligible");
    expect(state(rules({ experience: known({ minMonths: 0 }) }), "experience").state).toBe("eligible");
  });
  test("the M7 decision is reused: missing profile facts give cannot-tell, stated mismatch on verified evidence gives not-eligible, unknown listing facts give likely", () => {
    const stated = career({ id: "s", career: { workAuthorization: known({ mode: "restricted", countries: ["GB"] }) } });
    expect(assessCareerMatch({ c: stated, profile: profile(), today: TODAY }).eligibility.state).toBe("cannot-tell");
    expect(assessCareerMatch({ c: stated, profile: profile({ facts: { ...emptyFacts(), rightToWork: ["NG"] } }), today: TODAY }).eligibility.state).toBe("not-eligible");
    const unknownOnly = career({ id: "u" });
    const m = assessCareerMatch({ c: unknownOnly, profile: profile(), today: TODAY });
    expect(m.eligibility.state).toBe("likely");
    expect(m.eligibility.basis).toBe("listing-review");
    expect(m.eligibility.reasons.length).toBeGreaterThan(0);
  });
  test("a stated mismatch is not a hard no unless the eligibility evidence is verified (M7 gating carries over)", () => {
    const o = opp({ id: "g", verification: { ...opp({ id: "g" }).verification!, eligibility: { status: "unconfirmed", checkedAt: TODAY } } as never });
    const c = toCareerOpportunity({ ...o, career: { workAuthorization: known({ mode: "restricted", countries: ["GB"] }) } })!;
    const m = assessCareerMatch({ c, profile: profile({ facts: { ...emptyFacts(), rightToWork: ["NG"] } }), today: TODAY });
    expect(m.eligibility.state).toBe("likely");
  });
});

test.describe("preferences, readiness, priority", () => {
  test("preferences never gate: a work-mode mismatch changes the fit band, not eligibility", () => {
    const c = career({ id: "p", career: { location: known({ mode: "on_site", countries: ["NG"] }), compensation: known({ paid: false }) } });
    const m = assessCareerMatch({ c, profile: profile({ prefs: { workModes: ["remote"], paidOnly: true } }), today: TODAY });
    expect(m.preferences.factors.filter((f) => f.value === "mismatch").map((f) => f.key).sort()).toEqual(["paid", "work-mode"]);
    expect(m.eligibility.rules.find((r) => r.dimension === "location")?.state).toBe("eligible");
    expect(["limited", "mixed"]).toContain(m.preferences.band);
  });
  test("an unstated work mode or pay is unknown, not a match", () => {
    const m = assessCareerMatch({ c: career({ id: "q" }), profile: profile({ prefs: { workModes: ["remote"], paidOnly: true } }), today: TODAY });
    expect(m.preferences.factors.filter((f) => f.key === "work-mode" || f.key === "paid").every((f) => f.value === "unknown")).toBe(true);
  });
  test("readiness is passed through as its own result and an unlisted requirement set is unknown, not complete", () => {
    const c = career({ id: "r" });
    const none = assessCareerMatch({ c, profile: profile(), today: TODAY, readiness: { pct: null, covered: 0, total: 0, items: [], missing: [], inProgress: [], uncertain: [], byKind: {} } });
    expect(none.readiness?.known).toBe(false);
    const some = assessCareerMatch({ c, profile: profile(), today: TODAY, readiness: { pct: 50, covered: 1, total: 2, items: [], missing: [{ doc: "cv", label: "CV", kind: "cv", status: "missing", note: "", verify: false }], inProgress: [], uncertain: [], byKind: {} } });
    expect(some.readiness).toMatchObject({ known: true, covered: 1, total: 2, missing: ["CV"] });
  });
  test("priority orders by eligibility, then deadline; the nearer closing date comes first among equals", () => {
    const soon = assessCareerMatch({ c: career({ id: "soon", deadline: "2026-11-01" }), profile: profile(), today: TODAY });
    const later = assessCareerMatch({ c: career({ id: "later", deadline: "2027-02-01" }), profile: profile(), today: TODAY });
    const rolling = assessCareerMatch({ c: career({ id: "rolling", deadline: "" }), profile: profile(), today: TODAY });
    expect([later, rolling, soon].sort(compareMatches).map((m) => m.id)).toEqual(["soon", "later", "rolling"]);
  });
  test("payment and sponsorship play no part: the opportunity's `sponsored` flag does not change any result", () => {
    const a = assessCareerMatch({ c: career({ id: "a", sponsored: false }), profile: profile(), today: TODAY });
    const b = assessCareerMatch({ c: career({ id: "a", sponsored: true }), profile: profile(), today: TODAY });
    expect(b).toEqual(a);
  });
});

test.describe("no hiring probability", () => {
  test("no output field anywhere in a match is a probability, chance, odds or hiring score", () => {
    const c = career({ id: "inv", career: { skills: skills([PY, "hard", "assessed"], [SO, "preferred", "assessed"]), workAuthorization: known({ mode: "unrestricted", countries: [] }), location: known({ mode: "remote", countries: [] }), compensation: known({ paid: true }) } });
    for (const evidence of [[], [levelEv.assessed(PY)], [levelEv.demonstrated(PY), levelEv.demonstrated(SO)]]) {
      const m = assessCareerMatch({ c, profile: profile({ evidence }), today: TODAY });
      const bad = keysOf(m).filter((k) => FORBIDDEN.test(k));
      expect(bad).toEqual([]);
      // and no numeric "score" key is exposed on the match (preference alignment is a band, not a number)
      expect(keysOf(m)).not.toContain("score");
    }
  });
  test("the explanatory text never promises an outcome", () => {
    const c = career({ id: "txt", career: { skills: skills([PY, "hard", "assessed"]) } });
    const m = assessCareerMatch({ c, profile: profile(), today: TODAY });
    const text = JSON.stringify(m).toLowerCase();
    for (const phrase of ["you will be hired", "chance of", "probability", "likely to be selected", "likely to get"]) expect(text).not.toContain(phrase);
  });
});
