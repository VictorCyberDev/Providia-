import { expect, test } from "@playwright/test";
import { compileNewsroom } from "../../src/domain/today/edition";
import { compilePersonalToday, EMPTY_CONTEXT, sanitizeContext, type TodayContext } from "../../src/domain/today/personal";
import { contextFromState } from "../../src/lib/today/context";
import { defaultState, type State } from "../../src/lib/store";
import { BUSY_DAY, input, openVerified, real, withRecordedChange } from "./authority-fixture";

const ctx = (over: Partial<TodayContext> = {}): TodayContext => ({ ...EMPTY_CONTEXT, ...over });
const base = input(BUSY_DAY);
const result = compileNewsroom(base);

const SENSITIVE = { cgpa: { value: 4.91, scale: 5 }, dob: "2003-04-17", phone: "+2348012345678", institution: "Canary University of Lagos", guardian: { name: "Canary Guardian", email: "g@canary.test" }, exams: { waec: { reg: "REG-CANARY-123" } }, email: "canary@example.com", fullName: "Canary Person", vault: [{ name: "passport.pdf" }] };

test.describe("today: personalisation privacy", () => {
  test("sanitizeContext keeps only the allowlist and drops everything sensitive, whatever the caller sends", () => {
    const c = sanitizeContext({ ...SENSITIVE, country: "ng", fields: ["computing", "x".repeat(500)], savedIds: ["a", 7, null, "b"], lifecycleStage: "applying", extra: "x" });
    expect(Object.keys(c).sort()).toEqual(Object.keys(EMPTY_CONTEXT).sort());
    const json = JSON.stringify(c);
    for (const canary of ["4.91", "2003-04-17", "+234", "Canary", "REG-CANARY", "canary@", "passport"]) expect(json).not.toContain(canary);
    expect(c.country).toBe("NG");
    expect(c.fields).toEqual(["computing"]);
    expect(c.savedIds).toEqual(["a", "b"]);
    expect(sanitizeContext(null)).toEqual(EMPTY_CONTEXT);
    expect(sanitizeContext("junk").lifecycleStage).toBe("unknown");
    expect(sanitizeContext({ country: "Nigeria" }).country).toBeNull();
  });

  test("contextFromState projects a real app state: no CGPA, birth date, phone, institution, guardian, exams or documents ever enter", () => {
    const state: Partial<State> = {
      ...defaultState,
      profile: { ...defaultState.profile, country: "NG", level: "undergraduate", fields: ["computing"], goals: ["scholarship"], cgpa: { value: 4.91, scale: 5 }, dob: "2003-04-17", phone: "+2348012345678", institution: "Canary University of Lagos", guardian: { name: "Canary Guardian", email: "g@canary.test", status: "approved" }, exams: { waec: { reg: "REG-CANARY-123" } } },
      consents: { ...defaultState.consents, personalise: { on: true, since: 1, version: "v" } },
      saved: ["opp-1"],
    };
    const c = contextFromState(state);
    const json = JSON.stringify(c);
    for (const canary of ["4.91", "2003-04-17", "+234", "Canary", "REG-CANARY", "g@canary"]) expect(json).not.toContain(canary);
    expect(c).toMatchObject({ country: "NG", level: "undergraduate", fields: ["computing"], goals: ["scholarship"], savedIds: ["opp-1"] });
  });

  test("with 'Personalise matches' OFF the field of study and goals never enter, exactly as the matching code does", () => {
    const state: Partial<State> = { ...defaultState, profile: { ...defaultState.profile, country: "NG", fields: ["computing"], goals: ["scholarship"] }, consents: { ...defaultState.consents, personalise: { on: false, since: null, version: "v" } } };
    const c = contextFromState(state);
    expect(c.fields).toEqual([]);
    expect(c.goals).toEqual([]);
    expect(c.country).toBe("NG");
  });

  test("the public edition and items are byte-identical whoever is looking: personalisation cannot reach them", () => {
    const before = JSON.stringify(result);
    const saved = openVerified(BUSY_DAY)[0]!;
    const personal = compilePersonalToday(base, result, ctx({ country: "NG", fields: ["computing"], savedIds: [saved.id], trackedIds: ["canary-opp-id"], enrolledCourseSlugs: ["canary-course"] }));
    expect(JSON.stringify(result)).toBe(before);
    expect(before).not.toContain("canary-opp-id");
    expect(before).not.toContain("canary-course");
    expect(JSON.stringify(personal)).not.toContain("canary-opp-id"); // ids that match no listing surface nowhere
    // and the public compilers do not even accept a context
    expect(compileNewsroom.length).toBe(1);
  });

  test("the personal output holds public listing data and reasons only", () => {
    const personal = compilePersonalToday(base, result, ctx({ country: "NG", fields: ["computing"], goals: ["scholarship"], savedIds: [openVerified(BUSY_DAY)[0]!.id] }));
    const json = JSON.stringify(personal);
    for (const canary of ["4.91", "2003-04-17", "+234", "Canary", "REG-CANARY", "@example.com"]) expect(json).not.toContain(canary);
    for (const s of personal.sections) for (const i of s.items) expect(Object.keys(i).sort()).toEqual(["detail", "href", "id", "reasons", "refs", "title"]);
  });
});

test.describe("today: personalised edition", () => {
  test("with no context at all every section is honest about being empty and says what is missing", () => {
    const p = compilePersonalToday(base, result, ctx());
    expect(p.sections.map((s) => s.id)).toEqual(["saved_changes", "closing_on_your_list", "new_for_you", "keep_learning", "actions"]);
    expect(p.sections.find((s) => s.id === "saved_changes")!.items).toEqual([]);
    expect(p.sections.every((s) => s.emptyText.length > 10)).toBe(true);
    expect(p.missing.length).toBe(3);
    // new items still show, with eligibility stated as unknown rather than guessed
    const fresh = p.sections.find((s) => s.id === "new_for_you")!.items;
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh[0]!.reasons.join(" ")).toMatch(/depends on your country, which you have not set/);
  });

  test("a recorded change on a SAVED listing surfaces for that person only", () => {
    const o = openVerified(BUSY_DAY)[0]!;
    const changed = withRecordedChange({ ...o, lastVerified: BUSY_DAY }, BUSY_DAY);
    const inp = input(BUSY_DAY, { opportunities: real().map((x) => (x.id === o.id ? changed : x)) });
    const res = compileNewsroom(inp);
    const mine = compilePersonalToday(inp, res, ctx({ savedIds: [o.id] }));
    expect(mine.sections.find((s) => s.id === "saved_changes")!.items).toHaveLength(1);
    expect(mine.sections.find((s) => s.id === "saved_changes")!.items[0]!.reasons).toContain("You saved this listing.");
    expect(mine.sections.find((s) => s.id === "actions")!.items[0]!.title).toMatch(/Re-read before you apply/);
    const other = compilePersonalToday(inp, res, ctx({ savedIds: [] }));
    expect(other.sections.find((s) => s.id === "saved_changes")!.items).toEqual([]);
  });

  test("a deadline inside two weeks on the person's list becomes 'closing on your list' and the top action", () => {
    const closing = compileNewsroom(base).items.find((i) => i.franchise === "closing_soon")!;
    const cycleId = closing.draft.facts.find((f) => f.ref.endsWith(":deadline"))!.cycleId!;
    const p = compilePersonalToday(base, result, ctx({ trackedIds: [cycleId] }));
    const list = p.sections.find((s) => s.id === "closing_on_your_list")!.items;
    expect(list.map((i) => i.id)).toContain(cycleId);
    expect(list[0]!.reasons).toContain("You are tracking an application for this listing.");
    expect(p.sections.find((s) => s.id === "actions")!.items[0]!.title).toMatch(/^Finish your application:/);
    expect(p.sections.find((s) => s.id === "actions")!.items.length).toBeLessThanOrEqual(3);
  });

  test("new-for-you respects the listing's country list, fields and goals; it never claims eligibility", () => {
    const all = compilePersonalToday(base, result, ctx({ country: "NG" })).sections.find((s) => s.id === "new_for_you")!.items;
    for (const i of all) {
      const o = real().find((x) => `new-${x.id}`.startsWith(i.id.slice(0, 20)) || i.id.includes(x.id.slice(0, 20)));
      if (o && o.eligibility.countries !== "any") expect(o.eligibility.countries.map((c) => c.toUpperCase())).toContain("NG");
      expect(i.reasons[i.reasons.length - 1]).toMatch(/provider decides eligibility/);
    }
    // a country no listing names removes every listing that names countries
    const zz = compilePersonalToday(base, result, ctx({ country: "ZZ" })).sections.find((s) => s.id === "new_for_you")!.items;
    expect(zz.length).toBeLessThanOrEqual(all.length);
    // a field no listing names leaves only the listings that are open to any field
    const anyField = result.items.filter((i) => i.franchise === "new_opportunity" && real().find((o) => o.id === i.cycleId)!.fields.includes("any")).map((i) => i.draft.slug);
    const noMatch = compilePersonalToday(base, result, ctx({ country: "NG", fields: ["law-of-the-sea"] })).sections.find((s) => s.id === "new_for_you")!.items;
    expect(noMatch.map((i) => i.id).sort()).toEqual(anyField.filter((slug) => all.some((a) => a.id === slug)).sort());
    // a goal (kind of opportunity) nobody offers filters everything out
    expect(compilePersonalToday(base, result, ctx({ goals: ["accelerator-of-dreams"] })).sections.find((s) => s.id === "new_for_you")!.items).toEqual([]);
    // saved listings are not re-announced as new
    const savedId = result.items.find((i) => i.franchise === "new_opportunity")!.cycleId!;
    const withSaved = compilePersonalToday(base, result, ctx({ savedIds: [savedId] })).sections.find((s) => s.id === "new_for_you")!.items;
    expect(withSaved.length).toBe(compilePersonalToday(base, result, ctx()).sections.find((s) => s.id === "new_for_you")!.items.length - 1);
  });

  test("learning: continue what you started, then the next course on a path for your goal", () => {
    // only one course is authored in the repository today, so the path is a fixture built from real shapes: a real path with two real-shaped courses
    const c1 = base.courses[0]!;
    const c2 = { ...c1, slug: "fixture-course-two", title: "Fixture course two" };
    const real0 = base.paths[0]!;
    const path = { ...real0, id: "fixture-path", steps: [{ course: c1.slug }, { course: c2.slug }, { course: "not-yet-published" }] };
    const inp = { ...base, courses: [c1, c2], paths: [path] };
    const a = c1.slug;
    const b = c2.slug;
    const p = compilePersonalToday(inp, result, ctx({ enrolledCourseSlugs: [a], completedCourseSlugs: [], careerGoalRoleId: path.roles[0]! }));
    const learn = p.sections.find((s) => s.id === "keep_learning")!.items;
    expect(learn.some((i) => i.title.startsWith("Continue:"))).toBe(true);
    const next = learn.find((i) => i.title.startsWith("Next on your path"));
    expect(next).toBeTruthy();
    expect(next!.id).not.toContain(a);
    expect(next!.id).toContain(b);
    // completing the enrolled course removes the 'continue' line
    const done = compilePersonalToday(inp, result, ctx({ enrolledCourseSlugs: [a, b], completedCourseSlugs: [a, b] }));
    expect(done.sections.find((s) => s.id === "keep_learning")!.items).toEqual([]);
  });

  test("a day with nothing for this person says so plainly", () => {
    const far = real().filter((o) => o.deadline >= "2026-12-15");
    const inp = input("2026-10-10", { opportunities: far });
    const res = compileNewsroom(inp);
    const p = compilePersonalToday(inp, res, ctx({ country: "NG", fields: ["computing"] }));
    expect(p.nothingToday).toBe(true);
  });
});
