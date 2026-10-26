import { expect, test } from "@playwright/test";
import { assembleTwin, type TwinInput } from "../../src/domain/twin";
import { application, base, claimsOnly, ev, evidenceMeeting, launchAction, learningItem, nba, ROLE } from "./twin-fixture";

const BANNED = /hiring (probability|chance)|chance of (being )?hired|probability of (being )?(hired|selected)|you will (be )?hired|% chance/i;
const allText = (v: unknown): string => JSON.stringify(v);

test.describe("twin assembler: sections, sources and honesty", () => {
  test("no goal: the goal and gap sections are empty (not unknown), and the unknowns say so", () => {
    const t = assembleTwin(base({ career: { goal: null, diagnosis: null, change: null, lastSnapshotAt: null } }));
    expect(t.goal.availability).toBe("empty");
    expect(t.goal.data.hasGoal).toBe(false);
    expect(t.goal.data.label).toBeNull();
    expect(t.goal.data.coverage).toBeNull();
    expect(t.gaps.availability).toBe("empty");
    expect(t.unknowns.data.items.map((u) => u.id)).toContain("no-goal");
    expect(t.journey.data.stages.find((s) => s.id === "qualify")!.state).toBe("unknown");
    expect(t.journey.data.stages.find((s) => s.id === "understand")!.state).toBe("todo");
  });

  test("no evidence: proof is empty, every core requirement is unknown rather than failed", () => {
    const t = assembleTwin(base());
    expect(t.proof.availability).toBe("empty");
    expect(t.proof.data.proven).toEqual([]);
    expect(t.goal.availability).toBe("known");
    expect(t.goal.data.label).toBe("Missing Skill");
    expect(t.goal.data.noEvidenceCount).toBeGreaterThan(0);
    const u = t.unknowns.data.items.find((x) => x.id === "core-no-evidence");
    expect(u?.text).toMatch(/unknown, not a verdict/);
    expect(t.journey.data.stages.find((s) => s.id === "prove")!.state).toBe("todo");
  });

  test("only claims: claims are listed as claims, never as proof", () => {
    const t = assembleTwin(base({ evidence: claimsOnly() }));
    expect(t.proof.availability).toBe("partial");
    expect(t.proof.data.proven).toEqual([]);
    expect(t.proof.data.claimedOnly.length).toBe(ROLE.requirements.length);
    expect(t.unknowns.data.items.map((x) => x.id)).toContain("claims-only");
    expect(t.goal.data.label).toBe("Needs Evidence");
    expect(t.journey.data.stages.find((s) => s.id === "prove")!.state).toBe("current");
  });

  test("an authority that cannot vouch for a record does not turn a claim into proof", () => {
    const forged = ev(ROLE.requirements[0]!.skill, "assessment_passed", "2026-10-20T08:00:00.000Z", "learner");
    const t = assembleTwin(base({ evidence: [forged] }));
    expect(t.proof.data.proven).toEqual([]);
    expect(t.proof.data.totalSkillsWithEvidence).toBe(0);
  });

  test("ready: label Ready, no gaps, and the next action points at openings, not at a guess of success", () => {
    const t = assembleTwin(base({ evidence: evidenceMeeting() }));
    expect(t.goal.data.label).toBe("Ready");
    expect(t.gaps.data.items).toEqual([]);
    expect(t.gaps.why).toMatch(/Every stated requirement/);
    expect(t.proof.data.proven.length).toBeGreaterThan(0);
    expect(t.next.primary?.kind).toBe("look_for_openings");
    expect(t.next.primary?.href).toBe("/app/launch");
    expect(t.journey.data.stages.find((s) => s.id === "qualify")!.state).toBe("done");
  });

  test("proof lists assessed-or-higher skills newest first, each with its kind", () => {
    const [a, b, c] = ROLE.requirements;
    const t = assembleTwin(base({ evidence: [ev(a!.skill, "assessment_passed", "2026-10-01T00:00:00.000Z"), ev(b!.skill, "project_accepted", "2026-10-10T00:00:00.000Z"), ev(c!.skill, "lesson_completed", "2026-10-12T00:00:00.000Z")] }));
    expect(t.proof.data.proven.map((p) => p.skill)).toEqual([b!.skill, a!.skill]);
    expect(t.proof.data.proven[0]!.level).toBe("demonstrated");
    expect(t.proof.data.learningOnly).toBe(1);
    expect(t.proof.source.asOf).toBe("2026-10-12T00:00:00.000Z");
  });

  test("every section names its source and a reason", () => {
    const t = assembleTwin(base({ evidence: evidenceMeeting() }));
    for (const key of ["journey", "profile", "goal", "gaps", "proof", "learning", "fits", "applications", "deadlines", "interviews", "unknowns", "changes", "todayEdition"] as const) {
      const s = t[key];
      expect(s.source.module, key).toBeTruthy();
      expect(s.source.label, key).toBeTruthy();
      expect(s.why.length, key).toBeGreaterThan(10);
    }
  });

  test("signed out or accounts off: server-sourced sections are unavailable, never empty", () => {
    for (const account of ["signed-out", "offline", "error"] as const) {
      const t = assembleTwin(base({ account, career: null, learning: null, interviews: null, launch: null, evidence: [] }));
      expect(t.goal.availability, account).toBe("unavailable");
      expect(t.gaps.availability, account).toBe("unavailable");
      expect(t.proof.availability, account).toBe("unavailable");
      expect(t.learning.availability, account).toBe("unavailable");
      expect(t.interviews.availability, account).toBe("unavailable");
      expect(t.unknowns.data.items.map((u) => u.id)).toContain("account");
      expect(t.journey.data.stages.find((s) => s.id === "learn")!.state).toBe("unknown");
      expect(t.journey.data.stages.find((s) => s.id === "prove")!.state).toBe("unknown");
    }
  });

  test("learning: in-progress courses are ordered by last visit, with the resume point", () => {
    const t = assembleTwin(base({ learning: [learningItem({ slug: "a", title: "A", lastSeenAt: "2026-10-01T00:00:00.000Z" }), learningItem({ slug: "b", title: "B", lastSeenAt: "2026-10-24T00:00:00.000Z" }), learningItem({ slug: "c", title: "C", completed: true })] }));
    expect(t.learning.data.inProgress.map((l) => l.slug)).toEqual(["b", "a"]);
    expect(t.learning.data.resume?.slug).toBe("b");
    expect(t.learning.data.completed).toBe(1);
  });

  test("deadlines: only stated, future dates are placed; undated items are counted, closed ones are dropped, submitted ones are not deadlines", () => {
    const t = assembleTwin(
      base({
        applications: [
          application({ id: "a1", oppId: "o1", daysLeft: 9, deadline: "2026-11-03" }),
          application({ id: "a2", oppId: "o2", daysLeft: null, deadline: null }),
          application({ id: "a3", oppId: "o3", daysLeft: -2, deadline: "2026-10-23" }),
          application({ id: "a4", oppId: "o4", status: "submitted", daysLeft: 5, deadline: "2026-10-30" }),
        ],
        saved: [
          { id: "o5", title: "Saved five", href: "/app/s/o5", track: "funding", daysLeft: 3, deadline: "2026-10-28" },
          { id: "o1", title: "Already started", href: "/app/s/o1", track: "funding", daysLeft: 9, deadline: "2026-11-03" },
          { id: "o6", title: "Saved six", href: "/app/s/o6", track: "career", daysLeft: null, deadline: null },
        ],
      }),
    );
    expect(t.deadlines.data.items.map((d) => d.id)).toEqual(["o5", "a1"]);
    expect(t.deadlines.data.undated).toBe(2);
    expect(t.unknowns.data.items.find((u) => u.id === "undated")?.text).toMatch(/does not guess/);
  });

  test("an application whose official page lists no requirements has unknown readiness, not complete", () => {
    const t = assembleTwin(base({ applications: [application({ id: "x", requirementsDone: null, requirementsTotal: null })] }));
    expect(t.unknowns.data.items.map((u) => u.id)).toContain("requirements:x");
  });

  test("profile blockers make matching unavailable and show a blocking action first", () => {
    const t = assembleTwin(base({ profile: { blockers: ["Education level"], strengthPct: 20, missing: [] }, launch: nba(launchAction({ kind: "complete_course", tier: 5 })) }));
    expect(t.fits.availability).toBe("unavailable");
    expect(t.next.primary?.id).toBe("profile:complete:onboarding");
    expect(t.next.primary?.tierId).toBe("blocking");
  });

  test("fits are ordered strong first, then by nearest stated deadline", () => {
    const fit = (id: string, strong: boolean, daysLeft: number | null) => ({ id, title: id, href: `/app/s/${id}`, track: "funding" as const, label: "x", basis: "m7-priority" as const, strong, daysLeft, deadline: null, why: [] });
    const t = assembleTwin(base({ fits: [fit("c", false, 2), fit("b", true, null), fit("a", true, 5)] }));
    expect(t.fits.data.fits.map((f) => f.id)).toEqual(["a", "b", "c"]);
  });

  test("assembly is deterministic: the same input gives byte-identical output", () => {
    const input = base({ evidence: evidenceMeeting("assessed"), learning: [learningItem()], launch: nba(launchAction({ kind: "complete_course", tier: 5, courseSlug: "python-for-ai" })), funding: null });
    expect(JSON.stringify(assembleTwin(input))).toBe(JSON.stringify(assembleTwin(structuredClone(input) as TwinInput)));
  });

  test("no hiring probability, selection chance or protected-trait inference appears anywhere in the output", () => {
    const outputs = [
      assembleTwin(base()),
      assembleTwin(base({ evidence: evidenceMeeting() })),
      assembleTwin(base({ evidence: claimsOnly(), applications: [application()], funding: null })),
      assembleTwin(base({ account: "offline", career: null, learning: null, interviews: null, launch: null })),
    ];
    for (const t of outputs) {
      const text = allText(t);
      // A sentence may mention hiring only to deny it ("is not a chance of being hired").
      for (const sentence of text.split(/(?<=[.!?])\s+|\\n/)) if (BANNED.test(sentence)) expect(sentence, "only a denial may mention it").toMatch(/\b(not|never|no)\b/i);
      expect(text).not.toMatch(/\b(gender|ethnicity|religion|disability|nationality guess|age group)\b/i);
    }
    // The only mention of hiring is the disclaimer, which denies it.
    expect(assembleTwin(base()).goal.data.disclaimer).toMatch(/not a hiring probability/);
  });
});
