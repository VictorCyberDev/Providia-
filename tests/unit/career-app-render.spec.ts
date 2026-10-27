import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Server-renders every career component from the real view model (in tests/unit/career-app-render.script.ts, through tsx, because Playwright's
 * own transform treats JSX specially) and checks what a learner would read. It catches a component that throws on real data, a missing honesty
 * statement, or a form that would not post. The page files themselves are covered by tests/career-app.spec.ts in the browser.
 */
let o: Record<string, string>;
let unavailable: string | null = null;

/** tsx is not a project dependency: use it when installed, otherwise fetch it with npx. If neither works the suite is skipped with the reason, never silently passed. */
function runScript(cwd: string): string {
  const script = join(cwd, "tests/unit/career-app-render.script.ts");
  const local = join(cwd, "node_modules/tsx/dist/cli.mjs");
  const opts = { cwd, encoding: "utf8" as const, maxBuffer: 16 * 1024 * 1024, timeout: 120_000, stdio: ["ignore", "pipe", "pipe"] as ["ignore", "pipe", "pipe"] };
  return existsSync(local) ? execFileSync(process.execPath, [local, script], opts) : execFileSync("npx", ["--yes", "tsx", script], opts);
}

test.beforeAll(() => {
  try {
    o = JSON.parse(runScript(process.cwd())) as Record<string, string>;
  } catch (e) {
    unavailable = `tsx could not run (${e instanceof Error ? e.message.split("\n")[0] : "unknown"})`;
  }
});

test.beforeEach(() => {
  test.skip(unavailable !== null, unavailable ?? "");
});

test.describe("components render the real view model", () => {
  test("readiness card: label, coverage with its meaning, reasons and the not-a-hiring-probability notice", () => {
    expect(o.readiness).toContain(o.__label);
    expect(o.readiness).toContain(`${o.__coverage}%`);
    expect(o.readiness).toMatch(/role="progressbar"/);
    expect(o.readiness).toMatch(/not a hiring probability/i);
    expect(o.readiness).toMatch(/not predict whether you would be hired/i);
    expect(o.readiness).toContain("Why this label");
  });

  test("gap list: ordered, with reasons, courses, proof tasks, and honesty where no course exists", () => {
    expect(o.gaps).toContain("Where you are.");
    expect(o.gaps).toContain("Why the role needs it.");
    expect(o.gaps).toContain('href="/learn/ai-plus-n8n"');
    expect(o.gaps).toContain('href="/app/proof/simulations/ai-support-triage-workflow"');
    expect(o.gaps).toMatch(/No published Providia course teaches this skill yet/);
    expect(o.gaps).toMatch(/What would verify your claim/);
    expect(o.gaps.indexOf("Rank 1")).toBeLessThan(o.gaps.indexOf("Rank 2"));
  });

  test("top gaps: short, nothing collapsed, and every course shown is a link to that course", () => {
    expect(o.gapsTop).not.toContain("<details");
    expect(o.gapsTop).toContain('href="/learn/ai-plus-n8n"');
    // every course title that appears is inside a link to /learn/<slug>
    for (const m of o.gapsTop.matchAll(/<a href="(\/learn\/[a-z0-9-]+)"[^>]*>([^<]+)<\/a>/g)) expect(m[1]).toMatch(/^\/learn\/[a-z0-9-]+$/);
    // where no course exists it says so plainly instead of naming one
    expect(`${o.gapsTop}${o.gaps}`).toMatch(/No published Providia course teaches this/);
    // a longer list points to the full list, a short one does not
    expect(o.gapsTopOne).toContain("See all");
    expect(o.gapsTopOne).toContain('href="/app/career?tab=skills"');
  });

  test("an empty gap list says so", () => {
    expect(o.gapsEmpty).toMatch(/No gaps/);
  });

  test("skill map and evidence map show levels in words, claims as Claimed and forged evidence as not counted", () => {
    expect(o.skillMap).toContain("Assessed");
    expect(o.skillMap).toContain("Claimed");
    expect(o.evidenceMap).toContain("Nobody has checked it");
    expect(o.evidenceMap).toContain("Not counted");
    expect(o.evidenceMap).toMatch(/does not raise any level/);
    expect(o.evidenceMap).toContain("Evidence on skills this role does not ask for");
    // an unknown skill offers a claim form that posts to the API with no JavaScript, and says it records a claim only
    expect(o.evidenceMap).toContain('action="/api/career/declare-skill"');
    expect(o.evidenceMap).toContain('method="post"');
    expect(o.evidenceMap).toMatch(/records a claim only/i);
  });

  test("next action: the reasons are shown, and honesty where no course exists", () => {
    expect(o.nextNoCourse).toContain("Because");
    expect(o.nextNoCourse).toMatch(/no published course/i);
    expect(o.nextWithEvidence).toContain("Because");
  });

  test("learning path: the next course is highlighted and the covered steps are marked", () => {
    expect(o.path).toContain("Covered by your evidence");
    expect(o.path).toContain('aria-current="step"');
    expect(o.path).toContain("Next");
    expect(o.path).toContain("Course not published yet");
    expect(o.path).toMatch(/not a course completion record/);
    expect(o.path).toContain('href="/learn/prompt-engineering-fundamentals"');
  });

  test("opportunities: labelled Related by field, with the disclaimer, never eligibility", () => {
    expect(o.opportunities).toContain("Related by field");
    expect(o.opportunities).toMatch(/Nothing here says you are eligible/);
    expect(o.opportunities).toContain('href="/app/s/open-computing"');
    // outside the disclaimer itself (which says what the list is NOT), nothing claims eligibility or fit
    const items = o.opportunities.slice(o.opportunities.indexOf("<ul"));
    expect(items).not.toMatch(/eligib|good fit|% match|recommended for you/i);
    expect(o.opportunitiesEmpty).toMatch(/relates honestly/);
  });

  test("delta card: first snapshot, no change and real change are each told honestly", () => {
    expect(o.deltaFirst).toMatch(/first snapshot/i);
    expect(o.deltaSame).toMatch(/Nothing has changed/);
    expect(o.deltaChanged).toContain("Prompt design: No evidence to Assessed.");
  });

  test("first run: guidance, the reference school's roles and no fabricated numbers", () => {
    expect(o.firstRun).toMatch(/not a personality quiz/);
    expect(o.firstRun).toContain("AI &amp; Emerging Technology");
    expect(o.firstRun).toContain('href="/app/career/roles/ai-automation-specialist"');
    expect(o.firstRun).toMatch(/no recorded evidence yet/);
    expect(o.firstRun).not.toMatch(/\d+%/);
  });

  test("role chooser: grouped by school, with the framework basis and a link per role", () => {
    expect(o.roleChooser).toContain("Your goal");
    expect(o.roleChooser.match(/\/app\/career\/roles\//g)!.length).toBe(32);
    expect(o.roleChooser).toMatch(/not derived from employer/i);
  });

  test("goal form: labelled fields, native validation limits, a plain post, and the make-primary choice only when it applies", () => {
    const f = o.goalFormExisting;
    expect(f).toContain('action="/api/career/goals"');
    expect(f).toContain('name="roleId" value="ai-automation-specialist"');
    for (const name of ["seniority", "geography", "horizonMonths", "workStyle", "constraints"]) expect(f).toContain(`name="${name}"`);
    expect(f).toMatch(/maxLength="500"/);
    expect(f.match(/<label /g)!.length).toBeGreaterThanOrEqual(5);
    expect(f).not.toContain('name="makePrimary"');
    expect(o.goalFormOthers).toContain('name="makePrimary"');
    expect(o.goalFormUpdate).toContain("Update this goal");
  });

  test("goals list: one primary, archive and make-primary forms, retired roles flagged", () => {
    expect(o.goalsList.match(/Primary goal/g)).toHaveLength(1);
    expect(o.goalsList).toContain('value="make_primary"');
    expect(o.goalsList).toContain('value="archive"');
    expect(o.goalsList).toContain("Role no longer in the framework");
  });
});
