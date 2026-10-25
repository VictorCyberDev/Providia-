import { expect, test } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { assessCareerMatch, parseCareerBlock, LAUNCH_KINDS } from "../../src/domain/launch";
import { careerOpportunities, slimOpportunity, courseOffers } from "../../src/lib/launch/catalogue";
import { osPlanFor, readinessFor } from "../../src/lib/launch/application";
import { profile, TODAY } from "./launch-fixture";

test.describe("career catalogue over the ordinary opportunity data", () => {
  const careers = careerOpportunities();

  test("only career-launch kinds are included, from the same records the rest of the app uses", () => {
    expect(careers.length).toBeGreaterThan(0);
    for (const c of careers) expect((LAUNCH_KINDS as readonly string[]).includes(c.kind)).toBe(true);
  });

  test("every real record works through match, readiness and the Application OS plan without errors, and unknown stays unknown", () => {
    for (const c of careers) {
      const readiness = readinessFor(c.o, null, { vault: [], letters: [], today: TODAY });
      const m = assessCareerMatch({ c, profile: profile(), today: TODAY, readiness });
      // no career block on today's records: qualification is unknown, never qualified
      if (!c.hasCareerBlock) {
        expect(m.qualification.state).toBe("unknown");
        expect(m.bucket).not.toBe("qualified-now");
      }
      expect(m.lifecycle.open ? m.lifecycle.state : "closed-ish").not.toBe("closed");
      const app = { id: "a", oppId: c.o.id, status: "in-progress" as const, createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null };
      expect(osPlanFor(c.o, app, { vault: [], letters: [], today: TODAY }).totalGates).toBe(3);
    }
  });

  test("the client copy drops the article and keeps only a validated career block", () => {
    const o = { ...careers[0]!.o, article: { headline: "x" } as never, career: { skills: { state: "known", value: [{ skill: "ai.not-real", level: "assessed", strength: "hard" }] } } };
    const slim = slimOpportunity(o);
    expect(slim.article).toBeUndefined();
    expect((slim.career as { skills: { state: string } }).skills.state).toBe("unknown");
  });

  test("every career block in content/opportunities parses cleanly against the registry", () => {
    const dir = join(process.cwd(), "content/opportunities");
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
      const r = JSON.parse(readFileSync(join(dir, f), "utf8")) as { career?: unknown };
      if (r.career === undefined) continue;
      expect(parseCareerBlock(r.career).errors, f).toEqual([]);
    }
  });

  test("published courses become CourseOffers the career domain can plan with", () => {
    const offers = courseOffers();
    expect(offers.length).toBeGreaterThan(0);
    expect(offers.every((o) => o.published && o.skills.length > 0)).toBe(true);
  });
});
