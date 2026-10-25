import { expect, test } from "@playwright/test";
import type { RequiredLevel } from "../../src/domain/launch";
import { diagnose } from "../../src/domain/career/diagnosis";
import type { CourseOffer } from "../../src/domain/career/types";
import { assessCareerMatch, emptyFacts, emptyInterviewState, mergedFramework, nextBestLaunchAction, type CareerMatch, type CareerOpportunity, type CareerProfile, type LaunchNbaInput, type NbaEnrollment } from "../../src/domain/launch";
import { nbaApplication, osPlanFor, readinessFor, FINAL_REVIEW, PORTAL_REVIEW } from "../../src/lib/launch/application";
import type { Application } from "../../src/lib/store";
import { opp, career, profile, levelEv, known, TODAY } from "./launch-fixture";

const PY = "ai.python-for-ai";
const API = "ai.api-and-json-handling";
const SO = "ai.structured-outputs";
const skills = (...s: Array<[string, "hard" | "preferred", string]>) => known(s.map(([skill, strength, level]) => ({ skill, strength, level: level as RequiredLevel })));

const catalog: CourseOffer[] = [
  { slug: "python-for-ai", title: "Python for AI", published: true, skills: [{ skill: PY, upTo: "assessed" }], hasAssessment: true, hasProject: true, hasSimulation: false },
  { slug: "apis-and-json", title: "APIs and JSON", published: true, skills: [{ skill: API, upTo: "demonstrated" }], hasAssessment: true, hasProject: true, hasSimulation: false },
];

const app = (oppId: string, over: Partial<Application> = {}): Application => ({ id: `app-${oppId}`, oppId, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null, ...over });
const ctx = { vault: [], letters: [], today: TODAY };

function input(over: Partial<LaunchNbaInput> & { opps?: CareerOpportunity[]; profile?: CareerProfile }): LaunchNbaInput {
  const p = over.profile ?? profile({ evidence: over.evidence ?? [] });
  const opportunities = (over.opps ?? []).map((c) => ({ c, match: assessCareerMatch({ c, profile: p, today: TODAY, skillName: (id) => id }) as CareerMatch }));
  return { today: TODAY, goal: null, diagnosis: null, catalog, evidence: p.evidence, enrollments: [], opportunities, saved: [], applications: [], interviews: emptyInterviewState(), skillName: (id) => id, ...over } as LaunchNbaInput;
}

const rec = { doc: "recommendation", label: "Recommendation letter", status: "confirmed" as const };
const stmt = { doc: "statement", label: "Statement", status: "confirmed" as const };

test.describe("combined next best action", () => {
  test("no goal, nothing saved: the action is to choose a goal, with a reason", () => {
    const nba = nextBestLaunchAction(input({}));
    expect(nba.primary?.kind).toBe("set_goal");
    expect(nba.primary?.because.length).toBeGreaterThan(0);
  });

  test("an urgent step in a started application outranks everything else, and says why", () => {
    const c = career({ id: "urgent", deadline: "2026-10-29", requirements: [rec, stmt] });
    const ready = career({ id: "ready", deadline: "2026-12-01", career: { skills: skills([PY, "hard", "assessed"]) } });
    const evidence = [levelEv.assessed(PY)];
    const a = app("urgent");
    const p = profile({ evidence });
    const nba = nextBestLaunchAction(
      input({
        profile: p,
        opps: [c, ready],
        applications: [nbaApplication(c, a, ctx)],
        goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" },
      }),
    );
    expect(nba.primary).toMatchObject({ kind: "request_recommendation", tier: 0, urgent: true, target: { type: "application", id: "app-urgent" } });
    expect(nba.primary?.because.join(" ")).toContain("4 days");
    expect(nba.queue.some((x) => x.kind === "apply" && x.target.id === "ready")).toBe(true);
  });

  test("the same step with plenty of time is in progress, not urgent (tier 1), and still ranks above starting something new", () => {
    const c = career({ id: "calm", deadline: "2027-02-20", requirements: [rec, stmt] });
    const ready = career({ id: "ready", deadline: "2026-12-01", career: { skills: skills([PY, "hard", "assessed"]) } });
    const p = profile({ evidence: [levelEv.assessed(PY)] });
    const nba = nextBestLaunchAction(input({ profile: p, opps: [c, ready], applications: [nbaApplication(c, app("calm"), ctx)] }));
    expect(nba.primary).toMatchObject({ kind: "request_recommendation", tier: 1, urgent: false });
    expect(nba.queue[0]).toMatchObject({ kind: "apply", tier: 3, target: { id: "ready" } });
  });

  test("a statement or document step maps to prepare_document with its lead time", () => {
    const c = career({ id: "doc", deadline: "2026-10-27", requirements: [stmt] });
    const nba = nextBestLaunchAction(input({ opps: [c], applications: [nbaApplication(c, app("doc"), ctx)] }));
    expect(nba.primary).toMatchObject({ kind: "prepare_document", urgent: true, tier: 0 });
  });

  test("a fully prepared application moves through review gates and then to submitting on the official portal", () => {
    const c = career({ id: "gates", deadline: "2027-02-20", requirements: [{ doc: "cv", label: "CV", status: "confirmed" }] });
    const done = (checklist: Record<string, boolean>) => nextBestLaunchAction(input({ opps: [c], applications: [nbaApplication(c, app("gates", { checklist: { cv: true, ...checklist } }), ctx)] })).primary!;
    expect(done({}).kind).toBe("review_application");
    expect(done({ [PORTAL_REVIEW]: true }).kind).toBe("review_application");
    const submit = done({ [PORTAL_REVIEW]: true, [FINAL_REVIEW]: true });
    expect(submit.kind).toBe("apply");
    expect(submit.because.join(" ")).toContain("does not submit for you");
  });

  test("Application OS integration: a career opportunity uses the ordinary readiness and plan machinery", () => {
    const o = opp({ id: "os", requirements: [rec, stmt, { doc: "cv", label: "CV", status: "verify" }] });
    const r = readinessFor(o, null, ctx);
    expect(r.total).toBe(3);
    expect(r.missing.length).toBe(3);
    const plan = osPlanFor(o, app("os"), ctx);
    expect(plan.stage).toBe("prepare");
    expect(plan.next.kind).toBe("requirement");
    expect(plan.totalGates).toBe(3);
  });

  test("a requirement the official page leaves unlisted never reads as complete: the action is to confirm the source", () => {
    const c = career({ id: "norequirements", deadline: "2027-02-20", requirements: [] });
    const nba = nextBestLaunchAction(input({ opps: [c], applications: [nbaApplication(c, app("norequirements"), ctx)] }));
    expect(nba.primary).toMatchObject({ kind: "wait_for_source_fact", tier: 1 });
  });

  test("an application on a closed opportunity is never pushed as open: it becomes a check of the official page", () => {
    const c = career({ id: "gone", deadline: "2026-10-01", requirements: [rec] });
    const nba = nextBestLaunchAction(input({ opps: [c], applications: [nbaApplication(c, app("gone"), ctx)] }));
    const all = [nba.primary!, ...nba.queue];
    expect(all.some((x) => x.kind === "apply" || x.kind === "request_recommendation")).toBe(false);
    const check = all.find((x) => x.kind === "check_official_page");
    expect(check?.tier).toBe(7);
    expect(check?.because.join(" ")).toContain("will not encourage submitting");
  });

  test("submitted with an interview in the process: practise the interview, ahead of goal-level learning", () => {
    const c = career({ id: "sub", deadline: "2027-02-20", article: { headline: "x", dek: "x", kicker: "x", editor: "x", editorRole: "x", authorship: "researched-with-ai-reviewed", reviewedOn: TODAY, readMinutes: 2, whoFor: [], whatYouGet: "", howToApply: ["Apply online", "Shortlisted candidates attend an interview"], tips: "", insight: { commonMistake: "", typicalTimeline: "" } } as never });
    const a = app("sub", { status: "submitted", submittedAt: 5 });
    const p = profile();
    const diagnosis = diagnose(mergedFramework(), "ai-automation-specialist", []);
    const nba = nextBestLaunchAction(input({ profile: p, opps: [c], applications: [nbaApplication(c, a, ctx)], goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis }));
    expect(nba.primary).toMatchObject({ kind: "practise_interview", tier: 2 });
    expect(nba.primary?.because.join(" ")).toContain("You have not practised yet");
  });

  test("qualified, open, not started: apply, ordered by nearest closing date; never for an ineligible or closed one", () => {
    const mk = (id: string, deadline: string, extra: Record<string, unknown> = {}) => career({ id, deadline, career: { skills: skills([PY, "hard", "assessed"]), ...extra } });
    const near = mk("near", "2026-11-10");
    const far = mk("far", "2027-03-01");
    const wrong = mk("wrong", "2026-11-02", { workAuthorization: known({ mode: "restricted", countries: ["GB"] }) });
    const closed = mk("closed", "2026-10-01");
    const p = profile({ evidence: [levelEv.assessed(PY)], facts: { ...emptyFacts(), rightToWork: ["NG"] } });
    const nba = nextBestLaunchAction(input({ profile: p, opps: [far, wrong, closed, near] }));
    const applies = [nba.primary!, ...nba.queue].filter((x) => x.kind === "apply").map((x) => x.target.id);
    expect(applies).toEqual(["near", "far"]);
  });

  test("qualified but eligibility cannot be checked: the action is to add the facts, naming them", () => {
    const c = career({ id: "needs-facts", deadline: "2026-12-01", career: { skills: skills([PY, "hard", "assessed"]), workAuthorization: known({ mode: "restricted", countries: ["GB"] }) } });
    const nba = nextBestLaunchAction(input({ profile: profile({ evidence: [levelEv.assessed(PY)] }), opps: [c] }));
    expect(nba.primary).toMatchObject({ kind: "complete_profile", tier: 3 });
    expect(nba.primary?.because.join(" ")).toContain("right to work");
  });

  test("a saved opportunity with an unmet prerequisite: finish the prerequisite first, and say which skill comes first", () => {
    const c = career({ id: "saved-api", deadline: "2027-01-15", career: { skills: skills([API, "hard", "assessed"]) } });
    const nba = nextBestLaunchAction(input({ opps: [c], saved: ["saved-api"] }));
    expect(nba.primary).toMatchObject({ kind: "finish_prerequisite", tier: 4, skill: PY, courseSlug: "python-for-ai" });
    expect(nba.primary?.because.join(" ")).toContain("comes before");
  });

  test("with the prerequisite practised, the course for the target skill is next, and enrollment progress is named", () => {
    const c = career({ id: "saved-api", deadline: "2027-01-15", career: { skills: skills([API, "hard", "assessed"]) } });
    const enrollments: NbaEnrollment[] = [{ slug: "apis-and-json", title: "APIs and JSON", lessonsPassed: 3, lessonsTotal: 8, completed: false }];
    const nba = nextBestLaunchAction(input({ evidence: [levelEv.practised(PY)], opps: [c], saved: ["saved-api"], enrollments }));
    expect(nba.primary).toMatchObject({ kind: "complete_course", courseSlug: "apis-and-json" });
    expect(nba.primary?.because.join(" ")).toContain("3 of 8 lessons");
  });

  test("practised but not assessed: verify with the assessment; assessed but a demonstrated skill is asked: strengthen with a project", () => {
    const verify = career({ id: "v", deadline: "2027-01-15", career: { skills: skills([PY, "hard", "assessed"]) } });
    const v = nextBestLaunchAction(input({ evidence: [levelEv.practised(PY)], opps: [verify], saved: ["v"] }));
    expect(v.primary?.kind).toBe("verify_evidence");
    const proof = career({ id: "p", deadline: "2027-01-15", career: { skills: skills([PY, "hard", "demonstrated"]) } });
    const pr = nextBestLaunchAction(input({ evidence: [levelEv.assessed(PY)], opps: [proof], saved: ["p"] }));
    expect(pr.primary?.kind).toBe("strengthen_project");
  });

  test("a claim alone is not progress: it becomes verify evidence, not apply", () => {
    const c = career({ id: "claim", deadline: "2027-01-15", career: { skills: skills([PY, "hard", "practised"]) } });
    const nba = nextBestLaunchAction(input({ evidence: [levelEv.exposed(PY)], opps: [c], saved: ["claim"] }));
    expect(nba.primary?.kind).toBe("verify_evidence");
    expect([nba.primary!, ...nba.queue].some((x) => x.kind === "apply")).toBe(false);
  });

  test("no published course: the gap is stated honestly, not hidden or invented", () => {
    const c = career({ id: "nocourse", deadline: "2027-01-15", career: { skills: skills([SO, "hard", "assessed"]) } });
    const nba = nextBestLaunchAction(input({ catalog: [], opps: [c], saved: ["nocourse"] }));
    expect(nba.primary?.kind).toBe("no_course_available");
    expect(nba.primary?.href).toBeNull();
  });

  test("a saved opportunity whose source states no deadline or skills: wait for / check the source, never assume", () => {
    const c = career({ id: "unknown", deadline: "", lastVerified: TODAY });
    const nba = nextBestLaunchAction(input({ opps: [c], saved: ["unknown"] }));
    const wait = [nba.primary!, ...nba.queue].find((x) => x.kind === "wait_for_source_fact");
    expect(wait).toMatchObject({ tier: 7, target: { id: "unknown" } });
    expect(wait?.because.join(" ")).toContain("a closing date");
    expect(wait?.because.join(" ")).toContain("won’t guess");
  });

  test("goal-level learning comes from the career diagnosis when nothing nearer needs attention", () => {
    const fw = mergedFramework();
    const diagnosis = diagnose(fw, "ai-automation-specialist", []);
    const nba = nextBestLaunchAction(input({ goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis }));
    expect(nba.primary?.tier).toBe(5);
    expect(["finish_prerequisite", "complete_course", "no_course_available"]).toContain(nba.primary?.kind);
    expect(nba.primary?.because.join(" ")).toContain("not a hiring chance");
  });

  test("interview baseline appears once a goal is set and there is little practice, and states that practice is not evidence", () => {
    const diagnosis = diagnose(mergedFramework(), "ai-automation-specialist", []);
    const nba = nextBestLaunchAction(input({ goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis }));
    const iv = [nba.primary!, ...nba.queue].find((x) => x.kind === "practise_interview");
    expect(iv?.tier).toBe(6);
    expect(iv?.because.join(" ")).toContain("not evidence of skill");
    const weak = nextBestLaunchAction(input({ goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis, interviews: { sessions: 2, lastPracticedOn: "2026-10-20", byCompetency: [{ competency: "agents", label: "Agent Engineering", points: 2, latest: 0.3, delta: -0.1, direction: "declining", weak: true }] } }));
    expect([weak.primary!, ...weak.queue].find((x) => x.kind === "practise_interview")?.because.join(" ")).toContain("Agent Engineering");
  });

  test("ordering is deterministic and every action carries at least one reason", () => {
    const a = career({ id: "a", deadline: "2026-11-20", career: { skills: skills([PY, "hard", "assessed"]) } });
    const b = career({ id: "b", deadline: "2027-01-20", career: { skills: skills([API, "hard", "assessed"]) } });
    const diagnosis = diagnose(mergedFramework(), "ai-automation-specialist", []);
    const mk = () => input({ evidence: [levelEv.assessed(PY)], opps: [b, a], saved: ["b"], goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis });
    const one = nextBestLaunchAction(mk());
    const two = nextBestLaunchAction({ ...mk(), opportunities: [...mk().opportunities].reverse() });
    expect(two).toEqual(one);
    const all = [one.primary!, ...one.queue];
    expect(all.every((x) => x.because.length > 0 && x.title.length > 0)).toBe(true);
    const tiers = all.map((x) => x.tier);
    expect([...tiers].sort((x, y) => x - y)).toEqual(tiers);
    expect(one.considered).toBeGreaterThanOrEqual(all.length);
  });

  test("no output field is a probability or hiring score", () => {
    const c = career({ id: "z", deadline: "2027-01-20", career: { skills: skills([API, "hard", "assessed"]) } });
    const nba = nextBestLaunchAction(input({ opps: [c], saved: ["z"], goal: { roleId: "ai-automation-specialist", roleName: "AI Automation Specialist" }, diagnosis: diagnose(mergedFramework(), "ai-automation-specialist", []) }));
    expect(JSON.stringify(nba)).not.toMatch(/probab|chance of (being )?(hired|selected)|hiring score|odds/i);
  });
});
