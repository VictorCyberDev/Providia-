import { expect, test } from "@playwright/test";
import { assembleTwin, chooseNext, PRECEDENCE, TIER } from "../../src/domain/twin";
import { career, profile, levelEv, TODAY as LAUNCH_TODAY } from "./launch-fixture";
import { assessCareerMatch, nextBestLaunchAction, type CareerMatch } from "../../src/domain/launch";
import { diagnose } from "../../src/domain/career/diagnosis";
import { mergedFramework } from "../../src/domain/launch";
import { nbaApplication } from "../../src/lib/launch/application";
import type { Application } from "../../src/lib/store";
import { base, funding, GOAL, launchAction, learningItem, nba, ROLE_ID } from "./twin-fixture";

const primary = (input: Parameters<typeof base>[0]) => chooseNext(base(input)).primary;

test.describe("twin precedence across modules", () => {
  test("the table is ordered and every tier has an id and a label", () => {
    expect(PRECEDENCE.map((p) => p.id)).toEqual(["deadline-critical", "blocking", "in-flight", "ready-to-apply", "getting-qualified", "learning", "goal", "explore", "check-source"]);
    expect(TIER["deadline-critical"]).toBe(0);
    for (const p of PRECEDENCE) expect(p.label.length).toBeGreaterThan(5);
  });

  test("an urgent funding step outranks a launch goal step and a course in progress", () => {
    const next = chooseNext(
      base({
        funding: funding({ kind: "request-recommendation", title: "Request your recommendation for Delta", hasApplication: true, urgent: true, daysLeft: 3 }),
        launch: nba(launchAction({ kind: "complete_course", tier: 5, courseSlug: "python-for-ai", title: "Learn Python" })),
        learning: [learningItem()],
      }),
    );
    expect(next.primary?.source).toBe("funding");
    expect(next.primary?.tierId).toBe("deadline-critical");
    expect(next.queue.map((a) => a.source)).toContain("launch");
  });

  test("conflicting deadlines: the nearest stated deadline wins, and an unstated one never beats a stated one", () => {
    const a = launchAction({ kind: "prepare_document", tier: 0, urgent: true, daysLeft: 4, target: { type: "application", id: "a" }, title: "A" });
    const b = launchAction({ kind: "prepare_document", tier: 0, urgent: true, daysLeft: 2, target: { type: "application", id: "b" }, title: "B" });
    const c = launchAction({ kind: "prepare_document", tier: 0, urgent: true, daysLeft: null, target: { type: "application", id: "c" }, title: "C" });
    expect(primary({ launch: nba(a, b, c) })?.title).toBe("B");
    expect(chooseNext(base({ launch: nba(a, b, c) })).queue.map((x) => x.title)).toEqual(["A", "C"]);
  });

  test("a funding deadline of 2 days beats a launch deadline of 5 days, and vice versa", () => {
    const l = launchAction({ kind: "request_recommendation", tier: 0, urgent: true, daysLeft: 5, target: { type: "application", id: "l" } });
    expect(primary({ launch: nba(l), funding: funding({ urgent: true, hasApplication: true, daysLeft: 2 }) })?.source).toBe("funding");
    expect(primary({ launch: nba(l), funding: funding({ urgent: true, hasApplication: true, daysLeft: 9 }) })?.source).toBe("launch");
  });

  test("a blocking prerequisite outranks an in-flight application that is not urgent", () => {
    const pre = launchAction({ kind: "finish_prerequisite", tier: 4, title: "Finish the prerequisite first", courseSlug: "x" });
    const inflight = launchAction({ kind: "prepare_document", tier: 1, title: "Upload transcript", target: { type: "application", id: "a" } });
    expect(primary({ launch: nba(inflight, pre) })?.kind).toBe("finish_prerequisite");
    expect(primary({ launch: nba(inflight, pre) })?.tierId).toBe("blocking");
  });

  test("but an urgent step beats a blocking prerequisite", () => {
    const pre = launchAction({ kind: "finish_prerequisite", tier: 4, courseSlug: "x" });
    const urgent = launchAction({ kind: "prepare_document", tier: 0, urgent: true, daysLeft: 1, target: { type: "application", id: "a" } });
    expect(primary({ launch: nba(pre, urgent) })?.kind).toBe("prepare_document");
  });

  test("missing profile facts block everything that is not already urgent", () => {
    const blockers = ["Education level"];
    expect(primary({ profile: { blockers, strengthPct: 10, missing: [] }, launch: nba(launchAction({ kind: "prepare_document", tier: 1 })) })?.id).toBe("profile:complete:onboarding");
    const urgent = launchAction({ kind: "prepare_document", tier: 0, urgent: true, daysLeft: 1 });
    expect(primary({ profile: { blockers, strengthPct: 10, missing: [] }, launch: nba(urgent) })?.kind).toBe("prepare_document");
  });

  test("learning momentum: a course in progress outranks the generic goal step, and is not listed twice", () => {
    const goalStep = launchAction({ kind: "complete_course", tier: 5, courseSlug: "python-for-ai", title: "Learn Python", target: { type: "course", id: "python-for-ai" } });
    const other = launchAction({ kind: "verify_evidence", tier: 5, title: "Verify", target: { type: "skill", id: "s" } });
    const next = chooseNext(base({ launch: nba(other, goalStep), learning: [learningItem()] }));
    expect(next.primary?.id).toBe("launch:complete_course:course:python-for-ai");
    expect(next.primary?.tierId).toBe("learning");
    expect(next.primary?.cta).toBe("Continue");
    expect(next.primary?.href).toBe("/learn/python-for-ai/l4");
    expect([next.primary, ...next.queue].filter((a) => a!.title.includes("Python")).length).toBe(1);
  });

  test("a course in progress with no launch action covering it becomes a learning candidate with Learn's own resume point", () => {
    const next = chooseNext(base({ learning: [learningItem({ slug: "sql", title: "SQL basics", resume: { id: "l2", title: "Joins", href: "/learn/sql/l2" }, href: "/learn/sql/l2" })] }));
    expect(next.primary?.source).toBe("learn");
    expect(next.primary?.title).toBe("Continue SQL basics");
    expect(next.primary?.because.join(" ")).toMatch(/left off at “Joins”/);
  });

  test("a finished course never becomes an action", () => {
    expect(chooseNext(base({ learning: [learningItem({ completed: true, lessonsPassed: 10 })] })).primary).toBeNull();
  });

  test("funding information-only candidates (track, find-other) are not actions", () => {
    expect(primary({ funding: funding({ kind: "track-application" }) })).toBeNull();
    expect(primary({ funding: funding({ kind: "find-other" }) })).toBeNull();
  });

  test("funding start-application becomes a client-run action that carries its statement hand-off", () => {
    const p = primary({ funding: funding({ kind: "draft-statement", startOppId: "delta", thenPath: "statement", hasApplication: false }) });
    expect(p?.tierId).toBe("ready-to-apply");
    expect(p?.run).toEqual({ type: "start-application", oppId: "delta", then: "statement" });
  });

  test("choosing a goal sends the learner to the Career page, where the role chooser is", () => {
    const p = primary({ launch: nba(launchAction({ kind: "set_goal", tier: 5, href: "/app/learn", target: { type: "goal", id: null } })) });
    expect(p?.href).toBe("/app/career");
  });

  test("a launch apply action with no href starts an application on the client", () => {
    const p = primary({ launch: nba(launchAction({ kind: "apply", tier: 3, href: null, target: { type: "opportunity", id: "intern-1" } })) });
    expect(p?.run).toEqual({ type: "start-application", oppId: "intern-1" });
    expect(p?.cta).toBe("Start application");
  });

  test("explore guidance appears only when nothing else is pending, and then comes from the module that owns it", () => {
    const p = primary({ funding: funding({ kind: "explore", title: "Save a scholarship you like to plan your next step", cta: "Explore", href: "/app/explore", oppId: null, daysLeft: null, reason: null }) });
    expect(p?.tierId).toBe("explore");
    expect(chooseNext(base()).idle).toMatch(/Nothing needs your attention/);
  });

  test("the queue is capped, ids are unique, and `considered` counts every distinct candidate", () => {
    const many = Array.from({ length: 9 }, (_, i) => launchAction({ kind: "complete_course", tier: 5, target: { type: "course", id: `c${i}` }, courseSlug: `c${i}` }));
    const next = chooseNext(base({ launch: nba(many[0]!, ...many.slice(1)) }));
    expect(next.queue.length).toBe(6);
    expect(next.considered).toBe(9);
    const ids = [next.primary!, ...next.queue].map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("ordering is stable: shuffling the module inputs does not change the primary", () => {
    const a = launchAction({ kind: "practise_interview", tier: 6, target: { type: "interview", id: "r" } });
    const b = launchAction({ kind: "set_goal", tier: 5, target: { type: "goal", id: null } });
    expect(primary({ launch: nba(a, b) })?.kind).toBe("set_goal");
    expect(primary({ launch: nba(b, a) })?.kind).toBe("set_goal");
  });

  test("every action has at least one reason or an in-app/external destination, and tier labels match ids", () => {
    const next = chooseNext(base({ launch: nba(launchAction({ kind: "set_goal", tier: 5 }), launchAction({ kind: "wait_for_source_fact", tier: 7, href: "https://example.org/o" })), funding: funding() }));
    for (const a of [next.primary!, ...next.queue]) {
      expect(a.because.length).toBeGreaterThan(0);
      expect(a.tierLabel).toBe(PRECEDENCE[a.tier]!.label);
      expect(a.tierId).toBe(PRECEDENCE[a.tier]!.id);
    }
    expect(next.queue.find((a) => a.kind === "wait_for_source_fact")?.external).toBe(true);
  });
});

/* A real launch NBA through the real assembler: the Twin reuses the module's rules, it does not restate them. */
const PY = "ai.python-for-ai";
const ctx = { vault: [], letters: [], today: LAUNCH_TODAY };
const app = (oppId: string): Application => ({ id: `app-${oppId}`, oppId, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null });

test.describe("twin over the real launch NBA", () => {
  test("a started career application due in days is the Twin's primary, with the launch module's own reasons", () => {
    const stmt = { doc: "statement", label: "Statement", status: "confirmed" as const };
    const rec = { doc: "recommendation", label: "Recommendation letter", status: "confirmed" as const };
    const c = career({ id: "urgent", deadline: "2026-10-29", requirements: [rec, stmt] });
    const evidence = [levelEv.assessed(PY)];
    const p = profile({ evidence });
    const launch = nextBestLaunchAction({
      today: LAUNCH_TODAY,
      goal: GOAL,
      diagnosis: diagnose(mergedFramework(), ROLE_ID, evidence),
      catalog: [],
      evidence,
      enrollments: [],
      opportunities: [{ c, match: assessCareerMatch({ c, profile: p, today: LAUNCH_TODAY, skillName: (id) => id }) as CareerMatch }],
      saved: [],
      applications: [nbaApplication(c, app("urgent"), ctx)],
      interviews: { sessions: 0, lastPracticedOn: null, byCompetency: [] },
    });
    const t = assembleTwin(base({ launch, evidence }));
    expect(launch.primary?.tier).toBe(0);
    expect(t.next.primary?.tierId).toBe("deadline-critical");
    expect(t.next.primary?.title).toBe(launch.primary?.title);
    expect(t.next.primary?.because).toEqual(launch.primary?.because);
  });

  test("with a goal and nothing else the primary is the launch module's goal step (the Twin adds nothing)", () => {
    const evidence = [levelEv.exposed(PY)];
    const launch = nextBestLaunchAction({ today: LAUNCH_TODAY, goal: GOAL, diagnosis: diagnose(mergedFramework(), ROLE_ID, evidence), catalog: [], evidence, enrollments: [], opportunities: [], saved: [], applications: [], interviews: { sessions: 0, lastPracticedOn: null, byCompetency: [] } });
    const t = assembleTwin(base({ launch, evidence }));
    expect(t.next.primary?.source).toBe("launch");
    expect(t.next.primary?.title).toBe(launch.primary?.title);
  });
});
