import { expect, test } from "@playwright/test";
import { compileNewsroom } from "../../src/domain/today/edition";
import { compileApplicationClinic, compileCareerPathway, compileCareerQuestion, compileNewOpportunities, compileOpportunityOfTheDay, compileSkillSignal, compileVerifiedChanges, compileWorkSimulation } from "../../src/domain/today/franchises";
import { FRANCHISES, FRANCHISE_INFO } from "../../src/domain/today/types";
import { validateAsset } from "../../src/domain/authority/trace";
import { utilityGate } from "../../src/domain/authority/utility";
import { BUSY_DAY, demand, input, openVerified, QUIET_DAY, real, withRecordedChange } from "./authority-fixture";

test.describe("today: franchises are typed formats with their own compilers", () => {
  test("all ten franchises are declared with a title, a nature and a description", () => {
    expect(FRANCHISES).toHaveLength(10);
    for (const f of FRANCHISES) {
      expect(FRANCHISE_INFO[f].title.length).toBeGreaterThan(3);
      expect(FRANCHISE_INFO[f].description.length).toBeGreaterThan(20);
    }
  });

  test("on a busy day the real data yields every news franchise it has facts for, each passing the gate and the trace validator", () => {
    const r = compileNewsroom(input(BUSY_DAY));
    expect(r.rejected).toEqual([]);
    const kinds = new Set(r.items.map((i) => i.franchise));
    for (const f of ["new_opportunity", "closing_soon", "opportunity_of_the_day", "skill_signal", "career_pathway", "application_clinic", "work_simulation_spotlight"] as const) expect(kinds.has(f), f).toBe(true);
    for (const it of r.items) {
      expect(utilityGate(it.draft).ok, it.draft.slug).toBe(true);
      expect(validateAsset(it.draft).ok, it.draft.slug).toBe(true);
      expect(it.draft.slug).toMatch(/^[a-z0-9][a-z0-9-]{0,119}$/);
    }
    expect(new Set(r.items.map((i) => i.draft.slug)).size).toBe(r.items.length);
  });

  test("New Opportunity: only listings the real data confirmed in the window, open, verified, never a warning; each cites its official page", () => {
    const items = compileNewOpportunities(input(BUSY_DAY));
    expect(items.length).toBeGreaterThan(0);
    expect(items.length).toBeLessThanOrEqual(10);
    for (const it of items) {
      const o = real().find((x) => x.id === it.cycleId)!;
      expect(o.trust).toBe("verified");
      expect(o.deadline >= BUSY_DAY).toBe(true);
      expect(it.draft.facts.some((f) => f.sourceUrl?.startsWith("https://"))).toBe(true);
      expect(it.draft.links[0]!.path).toMatch(/^\/opportunities\//);
    }
    // a warning listing never becomes news, even if it looks fresh
    const warn = { ...real().find((o) => o.trust === "verified")!, id: "warn-x", slug: "warn-x", trust: "warning" as const, scamSignals: ["asks-payment" as const] };
    expect(compileNewOpportunities(input(BUSY_DAY, { opportunities: [warn] }))).toEqual([]);
    // unverified listings never become news either
    expect(compileNewOpportunities(input(BUSY_DAY, { opportunities: real().map((o) => ({ ...o, trust: "unverified" as const })) }))).toEqual([]);
  });

  test("an unconfirmed field is shown as not confirmed and produces no claim about it", () => {
    const o = openVerified(BUSY_DAY)[0]!;
    const noFunding = { ...o, lastVerified: BUSY_DAY, verification: { ...o.verification!, funding: { status: "unconfirmed" as const } } };
    const it = compileNewOpportunities(input(BUSY_DAY, { opportunities: [noFunding] }))[0]!;
    const card = it.draft.blocks.find((b) => b.type === "opportunity_card")!.rows[0]!;
    expect(card.cells.funding).toBeNull();
    expect(it.draft.summary.text).not.toMatch(/Funding:/);
    expect(it.draft.facts.some((f) => f.ref.endsWith(":funding"))).toBe(false);
  });

  test("Verified Change: NEVER invented. The real data records no change, so none is produced; a recorded change produces exactly one item", () => {
    expect(compileVerifiedChanges(input(BUSY_DAY))).toEqual([]);
    expect(compileNewsroom(input(BUSY_DAY)).edition.counts.changed).toBe(0);
    const o = openVerified(BUSY_DAY)[0]!;
    const changed = withRecordedChange({ ...o, lastVerified: BUSY_DAY }, BUSY_DAY, "The official page now shows a different closing date.");
    const items = compileVerifiedChanges(input(BUSY_DAY, { opportunities: [changed] }));
    expect(items).toHaveLength(1);
    const d = items[0]!.draft;
    expect(d.slug).toContain("change-");
    const hist = d.blocks.find((b) => b.type === "change_history")!.rows[0]!;
    expect(hist.cells.evidence).toBe("The official page now shows a different closing date.");
    // it does not state an old or new value: only that the field changed and when it was re-checked
    expect(d.summary.text).toMatch(/different from what it had recorded/);
    expect(d.summary.text).not.toMatch(/changed from|to \d/);
    // a changed field is not claimed as confirmed any more
    expect(d.facts.some((f) => f.ref === `fact:${o.id}:deadline`)).toBe(false);
    // outside the window it is old news
    expect(compileVerifiedChanges(input("2027-06-01", { opportunities: [changed] }))).toEqual([]);
    // and the edition counts it
    expect(compileNewsroom(input(BUSY_DAY, { opportunities: [changed] })).edition.counts.changed).toBe(1);
  });

  test("Closing Soon: confirmed deadlines inside two weeks, earliest first, days computed not asserted", () => {
    const r = compileNewsroom(input(BUSY_DAY));
    const cs = r.items.find((i) => i.franchise === "closing_soon")!;
    const rows = cs.draft.blocks.find((b) => b.type === "deadline_table")!.rows;
    const dates = rows.map((x) => x.derived![0]).map(Number);
    expect([...dates].sort((a, b) => a - b)).toEqual(dates);
    expect(dates.every((n) => n >= 0 && n <= 14)).toBe(true);
    expect(cs.draft.slug).toBe(`closing-soon-${BUSY_DAY}`);
    // none closing soon on a day when nothing is within two weeks: no item, not an empty page
    expect(compileNewsroom(input(QUIET_DAY)).items.some((i) => i.franchise === "closing_soon")).toBe(false);
  });

  test("Opportunity of the Day: deterministic by date, never sponsored, at least three days left, rule stated", () => {
    const a = compileOpportunityOfTheDay(input(BUSY_DAY));
    const b = compileOpportunityOfTheDay(input(BUSY_DAY));
    expect(a[0]!.draft.slug).toBe(b[0]!.draft.slug);
    const o = real().find((x) => x.id === a[0]!.cycleId)!;
    expect(o.sponsored).toBeFalsy();
    expect((Date.parse(o.deadline) - Date.parse(BUSY_DAY)) / 86_400_000).toBeGreaterThanOrEqual(3);
    expect(a[0]!.newsworthy).toBe(false);
    expect(a[0]!.draft.blocks[0]!.heading.text).toMatch(/not sponsored/);
    const allSponsored = real().map((x) => ({ ...x, sponsored: true }));
    expect(compileOpportunityOfTheDay(input(BUSY_DAY, { opportunities: allSponsored }))).toEqual([]);
    // different dates may pick different listings: the rule rotates
    const picks = new Set(["2026-09-27", "2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"].map((d) => compileOpportunityOfTheDay(input(d))[0]?.draft.slug.replace(/-\d{4}-\d{2}-\d{2}$/, "") + (compileOpportunityOfTheDay(input(d))[0]?.cycleId ?? "")));
    expect(picks.size).toBeGreaterThan(1);
  });

  test("Application Clinic: a checklist made only of CONFIRMED requirements, with the unconfirmed count stated", () => {
    const it = compileApplicationClinic(input(BUSY_DAY))[0]!;
    const o = real().find((x) => x.id === it.cycleId)!;
    const checklist = it.draft.blocks.find((b) => b.type === "checklist")!;
    expect(checklist.rows.length).toBe(o.requirements.filter((r) => r.status === "confirmed").length);
    const unconfirmed = o.requirements.filter((r) => r.status === "verify").length;
    if (unconfirmed) expect(checklist.intro!.text).toContain(`${unconfirmed} more`);
    for (const r of checklist.rows) expect(o.requirements.some((q) => q.label === r.cells.requirement && q.status === "confirmed")).toBe(true);
    expect(it.draft.links.some((l) => l.rel === "tool")).toBe(true);
  });

  test("Skill Signal, Career Pathway, Work Simulation use the authored curriculum and carry its facts", () => {
    const skill = compileSkillSignal(input(BUSY_DAY))[0]!;
    expect(skill.draft.facts.some((f) => f.kind === "career_framework")).toBe(true);
    expect(skill.draft.facts.some((f) => f.kind === "course")).toBe(true);
    const path = compileCareerPathway(input(BUSY_DAY))[0]!;
    const steps = path.draft.blocks.find((b) => b.type === "roadmap")!.rows;
    expect(steps.map((r) => r.cells.step)).toEqual(steps.map((_, i) => i + 1));
    const sim = compileWorkSimulation(input(BUSY_DAY))[0]!;
    expect(sim.draft.blocks[0]!.intro!.text).toMatch(/synthetic/i);
    expect(sim.draft.links[0]!.rel).toBe("tool");
  });

  test("Career Question needs real demand (>= 5 users, scored) matching a framework role; otherwise there is no item", () => {
    const fw = input(BUSY_DAY).frameworks.find((f) => f.roles.length)!;
    const role = fw.roles[0]!;
    expect(compileCareerQuestion(input(BUSY_DAY))).toEqual([]);
    const ok = compileCareerQuestion(input(BUSY_DAY, { demand: [demand({ id: "d1", intent: `${role.name} zzqx-typed-words` })] }));
    expect(ok).toHaveLength(1);
    expect(ok[0]!.draft.headline.text).toContain(role.name);
    expect(ok[0]!.draft.facts.some((f) => f.kind === "demand_object")).toBe(true);
    // demand alone never grounds anything: the page still rests on the framework
    expect(ok[0]!.draft.facts.some((f) => f.kind === "career_framework")).toBe(true);
    expect(compileCareerQuestion(input(BUSY_DAY, { demand: [demand({ id: "d2", intent: role.name, distinctUsers: 4 })] }))).toEqual([]);
    expect(compileCareerQuestion(input(BUSY_DAY, { demand: [demand({ id: "d3", intent: role.name, priorityScore: null })] }))).toEqual([]);
    expect(compileCareerQuestion(input(BUSY_DAY, { demand: [demand({ id: "d4", intent: "visa photo size" })] }))).toEqual([]);
    // the question text people typed is never exposed; only that the role came up
    expect(JSON.stringify(ok[0]!.draft)).not.toContain("zzqx");
  });

  test("public wording follows the trust glossary: the word 'Verified' never appears in headlines, summaries, headings, intros or column labels", () => {
    const far = real().filter((o) => o.deadline >= "2026-12-15");
    const o = openVerified(BUSY_DAY)[0]!;
    const changed = withRecordedChange({ ...o, lastVerified: BUSY_DAY }, BUSY_DAY);
    for (const r of [compileNewsroom(input(BUSY_DAY)), compileNewsroom(input("2026-10-10", { opportunities: far })), compileNewsroom(input(BUSY_DAY, { opportunities: [changed], demand: [] }))]) {
      for (const d of [r.edition.draft, ...r.items.map((i) => i.draft)]) {
        const text = [d.headline.text, d.summary.text, ...d.blocks.flatMap((b) => [b.heading.text, b.intro?.text ?? "", ...b.rows.flatMap((x) => Object.keys(x.cells))])].join("\n");
        expect(text, d.slug).not.toMatch(/verified/i);
      }
      expect(r.edition.sections.map((s) => s.heading).join()).not.toMatch(/verified/i);
    }
  });

  test("REGRESSION: every day across the real inventory's life compiles with nothing rejected by the gate or the trace validator", () => {
    const days: string[] = [];
    for (let t = Date.parse("2026-09-01T00:00:00Z"); t <= Date.parse("2027-02-01T00:00:00Z"); t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10));
    const bad: string[] = [];
    for (const d of days) {
      const r = compileNewsroom(input(d));
      for (const x of r.rejected) bad.push(`${d} ${x.slug}: ${x.reasons.join(",")}`);
      const v = validateAsset(r.edition.draft);
      if (!v.ok) bad.push(`${d} edition: ${v.violations.map((y) => y.code).join(",")}`);
    }
    expect(bad).toEqual([]);
  });

  test("the compilers are deterministic: the same input compiles to the same assets", () => {
    expect(JSON.stringify(compileNewsroom(input(BUSY_DAY)))).toBe(JSON.stringify(compileNewsroom(input(BUSY_DAY))));
  });
});

test.describe("today: the edition", () => {
  test("a busy day's edition counts what its items show and indexes every item", () => {
    const r = compileNewsroom(input(BUSY_DAY));
    const e = r.edition;
    expect(e.noNews).toBe(false);
    expect(e.counts.newlyVerified).toBe(r.items.filter((i) => i.franchise === "new_opportunity").length);
    expect(e.draft.headline.text).toContain(`${e.counts.newlyVerified} newly checked, ${e.counts.changed} changed, ${e.counts.closingSoon} closing soon`);
    const indexed = e.draft.blocks.find((b) => b.type === "index")!.rows.map((x) => x.path);
    expect(indexed.sort()).toEqual(r.items.map((i) => `/newsroom/${i.draft.slug}`).sort());
    expect(e.draft.slug).toBe(`today-${BUSY_DAY}`);
    expect(e.sections.map((s) => s.id)).toEqual(expect.arrayContaining(["new_verified", "new_funding", "internships_fellowships", "closing_soon", "verified_changes"]));
  });

  test("a healthy day can have NO news: the edition says so, in a traced claim, and invents nothing", () => {
    const far = real().filter((o) => o.deadline >= "2026-12-15");
    const r = compileNewsroom(input("2026-10-10", { opportunities: far }));
    expect(r.edition.noNews).toBe(true);
    expect(r.edition.counts).toMatchObject({ newlyVerified: 0, changed: 0, closingSoon: 0 });
    expect(r.edition.draft.headline.text).toMatch(/nothing new was checked, nothing changed and nothing closes soon/);
    expect(r.edition.draft.headline.traces.length).toBeGreaterThan(0);
    expect(validateAsset(r.edition.draft).ok).toBe(true);
    for (const id of ["new_verified", "new_funding", "internships_fellowships", "closing_soon", "verified_changes"]) expect(r.edition.sections.find((s) => s.id === id)!.slugs).toEqual([]);
    expect(r.items.every((i) => !i.newsworthy)).toBe(true);
    // the open inventory is still reported: that is real, useful and traced
    expect(r.edition.draft.blocks.some((b) => b.type === "inventory_insight")).toBe(true);
    expect(utilityGate(r.edition.draft).ok).toBe(true);
  });

  test("with no data at all the edition has no utility, so it cannot be published (the page says so instead)", () => {
    const empty = compileNewsroom(input("2026-10-10", { opportunities: [] }));
    expect(empty.edition.noNews).toBe(true);
    expect(utilityGate(empty.edition.draft).ok).toBe(false);
  });

  test("the inventory counts match the data: open verified listings by kind", () => {
    const r = compileNewsroom(input(BUSY_DAY));
    const inv = r.edition.draft.blocks.find((b) => b.type === "inventory_insight")!;
    const total = inv.rows.reduce((n, row) => n + Number(row.cells.openNow), 0);
    expect(total).toBe(r.edition.counts.open);
    expect(r.edition.counts.open).toBe(real().filter((o) => o.trust === "verified" && o.deadline >= BUSY_DAY && (!o.opens || o.opens <= BUSY_DAY)).length);
  });
});
