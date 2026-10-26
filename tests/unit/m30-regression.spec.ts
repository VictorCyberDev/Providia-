import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { diagnose, nextBestAction } from "../../src/domain/career/diagnosis";
import { FRAMEWORKS } from "../../src/domain/career/registry";
import type { EvidenceRecord } from "../../src/domain/career/types";
import { assessCareerMatch, emptyFacts, emptyPrefs, mergedFramework, toCareerOpportunity } from "../../src/domain/launch";
import { plural } from "../../src/domain/twin";
import { scoreDemandObject } from "../../src/domain/growth/score";
import { deriveOpportunityDomain } from "../../src/lib/opportunity-domain.mjs";
import { buildApplicationOsPlan } from "../../src/lib/intel/application-os";
import { assessEligibility } from "../../src/lib/intel/eligibility";
import { assessMatch } from "../../src/lib/intel/match";
import { assessPriority } from "../../src/lib/intel/priority";
import type { IntelProfile } from "../../src/lib/intel/profile";
import { assessReadiness } from "../../src/lib/intel/readiness";
import { checkoutAmountKobo, validReference, validSignature, verdict } from "../../src/lib/paystack";
import { loadCareerContent } from "../../src/lib/career/catalog-server";
import { buildOverview } from "../../src/lib/career/overview";
import { relatedOpportunities } from "../../src/lib/career/opportunity-link";
import { findRole } from "../../src/lib/career/framework";
import { searchOpportunities } from "../../src/lib/search/opportunity-search";
import { bestMatches } from "../../src/components/home/derive";
import { courseStatus, recordCompletionIfComplete } from "../../src/lib/learn/service";
import { courseWith, projectBody } from "./bridge-fixture";
import { submitCourseWork } from "../../src/lib/mastery/course";
import { reviewSubmission } from "../../src/lib/mastery/service";
import { fakeJudge, scoresAll, testDeps } from "../../src/lib/mastery/testing";
import { acceptedProject, taskOf } from "./bridge-fixture";
import { FakeLearnStore, FakeLedger } from "../fixtures/courses/fake-store";
import { permutation } from "../../src/domain/learn/completion";
import { submitAssessment, startAssessment, submitCheckpoint, type LearnDeps } from "../../src/lib/learn/service";
import { defaultProfile, getState, resetState, setState } from "../../src/lib/store";
import { FORBIDDEN_KEY, keysOf, TODAY } from "../m30/world";

/**
 * M30 regression gates: spot-checks of the invariants of M1 to M10 by calling the existing public functions on the REAL catalogue, plus tests for
 * the defects M30 found and fixed in other workstreams' code. Nothing here is weakened to pass; each assertion states the rule it protects.
 */
const profiles: Array<[string, IntelProfile]> = [
  ["empty", { country: "", level: "", fields: [], course: "", cgpa: null, goals: [], constraints: {} }],
  ["no country", { country: "", level: "undergraduate", fields: ["computing"], course: "", cgpa: null, goals: [], constraints: {} }],
  ["no level", { country: "NG", level: "", fields: ["computing"], course: "", cgpa: null, goals: [], constraints: {} }],
  ["full", { country: "NG", level: "postgraduate", fields: ["computing"], course: "Computer Science", cgpa: { value: 4.2, scale: 5 }, goals: [], constraints: {} }],
];

test.describe("M2: Provider -> Programme -> Cycle identity is unique and stable on the real catalogue", () => {
  test("every record's stored identity equals the derived one, ids are unique, and a programme has exactly one provider", () => {
    const withDomain = OPPORTUNITIES.filter((o) => o.domain);
    expect(withDomain.length).toBe(OPPORTUNITIES.length);
    for (const o of OPPORTUNITIES) {
      const d = deriveOpportunityDomain({ ...o, domain: undefined } as never);
      expect({ providerId: o.domain!.providerId, programmeId: o.domain!.programmeId, cycleId: o.domain!.cycleId, cycleKey: o.domain!.cycleKey, legacySlug: o.domain!.legacySlug }, o.id).toEqual({ providerId: d.providerId, programmeId: d.programmeId, cycleId: d.cycleId, cycleKey: d.cycleKey, legacySlug: d.legacySlug });
      expect(deriveOpportunityDomain({ ...o, domain: undefined } as never), `${o.id}: deriving twice gives the same identity`).toEqual(d);
    }
    for (const field of ["cycleId", "legacySlug"] as const) {
      const values = OPPORTUNITIES.map((o) => o.domain![field]);
      expect(new Set(values).size, `${field} is unique across the catalogue`).toBe(values.length);
    }
    expect(new Set(OPPORTUNITIES.map((o) => o.id)).size).toBe(OPPORTUNITIES.length);
    expect(new Set(OPPORTUNITIES.map((o) => o.slug)).size).toBe(OPPORTUNITIES.length);
    const providerOfProgramme = new Map<string, string>();
    for (const o of OPPORTUNITIES) {
      const seen = providerOfProgramme.get(o.domain!.programmeId);
      expect(seen === undefined || seen === o.domain!.providerId, `programme ${o.domain!.programmeId} belongs to one provider`).toBe(true);
      providerOfProgramme.set(o.domain!.programmeId, o.domain!.providerId);
    }
    const cycleOfProgramme = new Set(OPPORTUNITIES.map((o) => `${o.domain!.programmeId}|${o.domain!.cycleKey}`));
    expect(cycleOfProgramme.size, "a (programme, cycle key) pair is one cycle").toBe(OPPORTUNITIES.length);
  });

  test("identity does not move when the display fields change (title, summary, plan, sponsorship)", () => {
    for (const o of OPPORTUNITIES.slice(0, 10)) {
      const base = deriveOpportunityDomain({ slug: o.slug, id: o.id, title: o.title, shortTitle: o.shortTitle, provider: o.provider, type: o.type, officialUrl: o.officialUrl });
      const edited = deriveOpportunityDomain({ slug: o.slug, id: o.id, title: `${o.title} (edited)`, shortTitle: o.shortTitle, provider: o.provider, type: o.type, officialUrl: o.officialUrl });
      expect(edited.cycleId, o.id).toBe(base.cycleId);
      expect(edited.programmeId, o.id).toBe(base.programmeId);
    }
  });
});

test.describe("M7: eligibility never converts unknown into eligible", () => {
  test("whenever any rule is 'cannot-tell', the overall answer is not 'eligible' (every real opportunity, four profiles)", () => {
    let unknownRules = 0;
    for (const o of OPPORTUNITIES) {
      for (const [name, p] of profiles) {
        for (const today of [undefined, TODAY]) {
          const r = assessEligibility(o, p, today);
          if (r.rules.some((x) => x.state === "cannot-tell")) {
            unknownRules++;
            expect(r.state, `${o.id} / ${name} / ${today ?? "legacy"}`).not.toBe("eligible");
          }
          if (o.trust === "warning") expect(r.state, `${o.id}: a flagged listing is never eligible`).not.toBe("eligible");
        }
      }
    }
    expect(unknownRules, "the sweep actually met unknown rules").toBeGreaterThan(50);
  });

  test("with no country and no level nothing is eligible, and the basis says the profile is missing", () => {
    for (const o of OPPORTUNITIES) {
      const r = assessEligibility(o, profiles[0]![1], TODAY);
      expect(["cannot-tell", "not-eligible", "likely"], o.id).toContain(r.state);
      if (r.state === "cannot-tell") expect(r.basis, o.id).toBe("profile-missing");
    }
  });

  test("career eligibility (M16) keeps the same rule: unstated requirements and unsaid facts are unknown, so never eligible", () => {
    for (const o of OPPORTUNITIES) {
      const c = toCareerOpportunity(o);
      if (!c) continue;
      const m = assessCareerMatch({ c, profile: { intel: profiles[3]![1], facts: emptyFacts(), prefs: emptyPrefs(), evidence: [] }, today: TODAY });
      expect(m.eligibility.state, o.id).not.toBe("eligible");
      expect(m.qualification.state, `${o.id}: no stated skills is 'unknown', never 'qualified'`).toBe("unknown");
    }
  });
});

test.describe("M7, M13, M16, M17: no probability field in any intelligence output", () => {
  test("the outputs of every intelligence function, over the real catalogue, carry no probability-like key", () => {
    const evidence: EvidenceRecord[] = [{ id: "e1", skill: "ai.agent-architecture", kind: "assessment_passed", authority: "system", at: `${TODAY}T08:00:00Z` }];
    const outputs: unknown[] = [];
    for (const o of OPPORTUNITIES.slice(0, 25)) {
      const m = assessMatch(o, profiles[3]![1], TODAY);
      outputs.push(m, assessPriority(o, m, TODAY), assessReadiness({ requirements: o.requirements, vault: [], letters: [] }));
      const c = toCareerOpportunity(o);
      if (c) outputs.push(assessCareerMatch({ c, profile: { intel: profiles[3]![1], facts: emptyFacts(), prefs: emptyPrefs(), evidence }, today: TODAY }));
    }
    for (const role of FRAMEWORKS.flatMap((f) => f.roles).slice(0, 12)) {
      const d = diagnose(mergedFramework(), role.id, evidence);
      outputs.push(d, nextBestAction(mergedFramework(), d, evidence, loadCareerContent().offers));
    }
    outputs.push(buildApplicationOsPlan({ status: "in-progress", requirements: [], requirementsKnown: false, portalReviewed: false, finalReviewed: false, daysLeft: 10 }));
    outputs.push(scoreDemandObject([{ id: "a", metric: "searches", value: 10, distinctUsers: 9, observedOn: "2026-10-20", source: "s" }], "2026-10-20"));
    expect(outputs.length).toBeGreaterThan(60);
    const bad = keysOf(outputs).filter((k) => FORBIDDEN_KEY.test(k));
    expect([...new Set(bad)]).toEqual([]);
  });

  test("the career overview says in words that readiness is not a hiring probability", () => {
    const reg = findRole("ai-agent-engineer")!;
    const overview = buildOverview({ goals: [{ id: "g", userId: "u", roleId: reg.role.id, isPrimary: true, archivedAt: null, seniority: null, geography: null, horizonMonths: null, workStyle: null, constraints: null, createdAt: "", updatedAt: "" }], evidence: [], content: loadCareerContent(), snapshots: [], today: TODAY, opportunities: (r) => relatedOpportunities(r, { today: TODAY }) });
    expect(overview.primary!.readiness.disclaimer).toMatch(/not a hiring probability/i);
    expect(keysOf(overview).filter((k) => FORBIDDEN_KEY.test(k))).toEqual([]);
  });
});

test.describe("Plus status never affects eligibility, readiness, priority, ranking or career truth", () => {
  const sweep = () => {
    const evidence: EvidenceRecord[] = [{ id: "e1", skill: "ai.function-calling", kind: "assessment_passed", authority: "system", at: `${TODAY}T08:00:00Z` }];
    const out: unknown[] = [];
    for (const o of OPPORTUNITIES) {
      const m = assessMatch(o, profiles[3]![1], TODAY);
      out.push(assessEligibility(o, profiles[3]![1], TODAY), m, assessPriority(o, m, TODAY), assessReadiness({ requirements: o.requirements, vault: [], letters: [] }));
    }
    out.push(searchOpportunities(OPPORTUNITIES, { q: "scholarship" }, TODAY), searchOpportunities(OPPORTUNITIES, {}, TODAY));
    out.push(bestMatches({ ...defaultProfile, country: "NG", level: "undergraduate", fields: ["computing"] }, true, []).map((s) => [s.o.id, s.priority.band]));
    const d = diagnose(mergedFramework(), "ai-agent-engineer", evidence);
    out.push(d, nextBestAction(mergedFramework(), d, evidence, loadCareerContent().offers));
    return JSON.stringify(out);
  };

  test("flipping the learner's plan from free to plus changes no output of any of these functions", () => {
    resetState();
    const free = sweep();
    setState((s) => ({ ...s, plan: { ...s.plan, tier: "plus", renewsAt: Date.now() + 86_400_000 } }));
    expect(getState().plan.tier).toBe("plus");
    const plus = sweep();
    resetState();
    expect(plus).toBe(free);
    expect(free.length).toBeGreaterThan(10_000);
  });

  test("sponsorship is not an input either: toggling `sponsored` on a record changes no priority, eligibility or search order", () => {
    for (const o of OPPORTUNITIES.slice(0, 30)) {
      const a = assessMatch({ ...o, sponsored: false }, profiles[3]![1], TODAY);
      const b = assessMatch({ ...o, sponsored: true }, profiles[3]![1], TODAY);
      expect(JSON.stringify(assessPriority({ ...o, sponsored: true }, b, TODAY)), o.id).toBe(JSON.stringify(assessPriority({ ...o, sponsored: false }, a, TODAY)));
      expect(b.eligibility, o.id).toEqual(a.eligibility);
    }
    const order = (flag: boolean) => searchOpportunities(OPPORTUNITIES.map((o) => ({ ...o, sponsored: flag })), {}, TODAY).items.map((i) => i.id);
    expect(order(true)).toEqual(order(false));
  });

  test("source guard: none of the truth-bearing modules reads the learner's plan or a Plus flag", () => {
    const files = ["src/lib/intel/eligibility.ts", "src/lib/intel/match.ts", "src/lib/intel/priority.ts", "src/lib/intel/readiness.ts", "src/lib/intel/gaps.ts", "src/lib/search/opportunity-search.ts", "src/domain/career/diagnosis.ts", "src/domain/career/evidence.ts", "src/domain/launch/match.ts", "src/lib/career/overview.ts", "src/domain/mastery/policy.ts", "src/domain/learn/completion.ts"];
    for (const f of files) expect(readFileSync(join(process.cwd(), f), "utf8"), f).not.toMatch(/\bisPlus\b|plan\.tier|tier\s*===?\s*["']plus["']|getState\(\)\.plan|\.plusUntil|plus_until/);
  });
});

test.describe("payment entitlement helpers are unchanged and server-authoritative", () => {
  test("price in kobo comes from the server, signatures verify only with the right key, references are Providia's own", () => {
    expect(checkoutAmountKobo(1)).toEqual({ months: 1, kobo: 550_000 });
    expect(checkoutAmountKobo(12)).toEqual({ months: 12, kobo: 6_600_000 });
    for (const bad of [0, 2, -1, "12", null, { months: 12 }]) expect(checkoutAmountKobo(bad)).toEqual({ months: 1, kobo: 550_000 });
    expect(validSignature("{}", null, "sk_test_x")).toBe(false);
    expect(validSignature("{}", "short", "sk_test_x")).toBe(false);
    expect(validReference("pv_mfx1a2_0a1b2c3d4e")).toBe(true);
    expect(validReference("../../etc")).toBe(false);
    const expected = { reference: "pv_abc_123456", amountKobo: 550_000, currency: "NGN" };
    expect(verdict(expected, null)).toEqual({ kind: "unverified" });
    const paid = { status: "success", reference: expected.reference, amount: 550_000, currency: "NGN" };
    expect(verdict(expected, paid)).toEqual({ kind: "apply" });
    expect(verdict(expected, { ...paid, amount: 1 }), "only the exact amount grants Plus").toEqual({ kind: "mismatch", reason: "amount-mismatch" });
    expect(verdict(expected, { ...paid, currency: "USD" })).toEqual({ kind: "mismatch", reason: "currency-mismatch" });
    expect(verdict(expected, { ...paid, status: "failed" }).kind).toBe("record");
  });
});

test.describe("defects found by the M30 journey, fixed in the owning workstream's code", () => {
  test("Twin copy: plurals are English (opportunity -> opportunities, match -> matches, day -> days)", () => {
    expect([plural(1, "match"), plural(0, "match"), plural(2, "match")]).toEqual(["1 match", "0 matches", "2 matches"]);
    expect([plural(14, "day"), plural(1, "day")]).toEqual(["14 days", "1 day"]);
    expect([plural(3, "opportunity"), plural(2, "course"), plural(5, "skill"), plural(2, "core skill")]).toEqual(["3 opportunities", "2 courses", "5 skills", "2 core skills"]);
    expect(plural(2, "saved or started opportunity")).toBe("2 saved or started opportunities");
  });

  test("Growth score: the breakdown is identical whatever order the observations were read in (exclusions are sorted)", () => {
    const obs = [
      { id: "b", metric: "views" as const, value: 5, distinctUsers: 9, observedOn: "2027-01-01", source: "s" },
      { id: "a", metric: "views" as const, value: 5, distinctUsers: 9, observedOn: "2020-01-01", source: "s" },
      { id: "c", metric: "searches" as const, value: 5, distinctUsers: 9, observedOn: "2026-10-19", source: "s" },
    ];
    const one = scoreDemandObject(obs, "2026-10-20")!;
    expect(scoreDemandObject([...obs].reverse(), "2026-10-20")).toEqual(one);
    expect(one.excluded.map((e) => e.observationId)).toEqual(["a", "b"]);
  });

  test("Learn: a project accepted AFTER the assessment records the course completion (it used to wait for a certificate)", async () => {
    const course = courseWith({ projectRequired: true });
    const U = "00000000-0000-4000-8000-0000000030d1";
    const ADMIN = "00000000-0000-4000-8000-0000000030d2";
    const m = testDeps(fakeJudge(scoresAll(0.9)));
    const store = new FakeLearnStore();
    const ledger = new FakeLedger();
    let n = 0;
    const learn: LearnDeps = { store, evidence: ledger, projectAccepted: async (u, s, v) => acceptedProject(m.store, u, s, v), newSeed: () => `s-${(n++).toString(16).padStart(4, "0")}-0123456789abcdef` };
    for (const l of course.modules.flatMap((x) => x.lessons)) await submitCheckpoint(learn, { userId: U, course, lessonId: l.id, answers: l.checkpoint.map((q) => q.answer) });
    const started = await startAssessment(learn, { userId: U, course });
    const row = (await store.attempt(U, started.attemptId))!;
    const answers = Object.fromEntries(row.itemIds.map((id) => [id, permutation(row.seed, id, 4).indexOf(course.assessment.items.find((i) => i.id === id)!.answer)]));
    const out = await submitAssessment(learn, { userId: U, course, attemptId: started.attemptId, answers });
    expect(out.completion.complete).toBe(false);
    expect(store.completions.size, "assessment passed, project not accepted: nothing recorded").toBe(0);
    expect(await recordCompletionIfComplete(learn, U, course), "not complete yet: returns false and records nothing").toBe(false);
    expect(store.completions.size).toBe(0);
    const v = await submitCourseWork(m.deps, { userId: U, kind: "course_project", courseSlug: course.slug, content: projectBody(course), enrolled: async (u, s, ver) => (await store.enrollment(u, s, ver)) !== null }, (slug) => (slug === course.slug ? course : undefined));
    const task = taskOf(course);
    await reviewSubmission(m.deps, task, { reviewerId: ADMIN, submissionId: v.submissionId, decision: "approve", scores: Object.fromEntries(task.rubric.judged.map((j) => [j.id, 0.85])) });
    expect(store.completions.size, "the reviewer approved, but nothing has recorded the completion yet").toBe(0);
    expect(await recordCompletionIfComplete(learn, U, course), "what the review route now calls").toBe(true);
    expect(store.completions.has(`${U}|${course.slug}|${course.version}`)).toBe(true);
    expect(await recordCompletionIfComplete(learn, U, course), "idempotent").toBe(true);
    expect(store.completions.size).toBe(1);
    // the heal on read: a learner whose approval was recorded before this fix is repaired the next time they open the course
    store.completions.clear();
    const st = await courseStatus(learn, U, course);
    expect(st.completion.complete).toBe(true);
    expect(store.completions.size).toBe(1);
    // NEGATIVE: another learner with no accepted project is not completed by anyone's review
    const other = "00000000-0000-4000-8000-0000000030d3";
    await submitCheckpoint(learn, { userId: other, course, lessonId: course.modules[0]!.lessons[0]!.id, answers: course.modules[0]!.lessons[0]!.checkpoint.map((q) => q.answer) });
    expect(await recordCompletionIfComplete(learn, other, course)).toBe(false);
    expect(store.completions.has(`${other}|${course.slug}|${course.version}`)).toBe(false);
  });

  test("the review route records the completion after a course project is accepted (static contract)", () => {
    const route = readFileSync(join(process.cwd(), "src/app/api/mastery/review/[id]/route.ts"), "utf8");
    expect(route).toContain("recordCompletionIfComplete");
    expect(route).toMatch(/task\.kind === "course_project"/);
    expect(route.indexOf("reviewSubmission(")).toBeLessThan(route.indexOf("recordCompletionIfComplete("));
  });
});
