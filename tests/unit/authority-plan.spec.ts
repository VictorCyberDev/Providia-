import { expect, test } from "@playwright/test";
import { contentHash } from "../../src/domain/authority/assemble";
import { planAsset, similarity } from "../../src/domain/authority/plan";
import { utilityGate } from "../../src/domain/authority/utility";
import type { AssetDraft, ExistingAsset } from "../../src/domain/authority/types";
import { compileNewsroom } from "../../src/domain/today/edition";
import { BUSY_DAY, input, real } from "./authority-fixture";

const result = compileNewsroom(input(BUSY_DAY));
const item = result.items.find((i) => i.franchise === "new_opportunity")!.draft;
const clone = (d: AssetDraft): AssetDraft => JSON.parse(JSON.stringify(d)) as AssetDraft;

const existingFor = (d: AssetDraft, over: Partial<ExistingAsset> = {}): ExistingAsset => ({
  slug: d.slug, entityKey: d.entityKey, topicKey: d.topicKey, kind: d.kind, status: "active", headline: d.headline.text,
  latest: { version: 1, contentHash: contentHash(d), published: true, factRefs: d.facts.map((f) => ({ ref: f.ref, fingerprint: f.fingerprint })) },
  ...over,
});

test.describe("authority: deterministic planner (create | update | skip)", () => {
  test("no canonical asset and real utility: create, with the utility named", () => {
    const p = planAsset(item, []);
    expect(p.decision).toBe("create");
    expect(p.reasons).toContain("no_canonical_asset");
    expect(p.reasons.join(" ")).toContain("opportunity_card");
  });

  test("canonical exists and its facts are unchanged: skip (never churn a page)", () => {
    const p = planAsset(item, [existingFor(item)]);
    expect(p.decision).toBe("skip");
    expect(p.reasons).toEqual(["unchanged"]);
    expect(p.targetSlug).toBe(item.slug);
    // even if wording changed, unchanged facts mean nothing new to say
    const reworded = clone(item);
    reworded.summary = { ...reworded.summary, text: `${reworded.summary.text} ` };
    expect(planAsset(reworded, [existingFor(item)]).decision).toBe("skip");
  });

  test("canonical exists and an underlying verified fact changed: update, naming the changed refs", () => {
    const old = existingFor(item);
    const deadline = item.facts.find((f) => f.ref.endsWith(":deadline"));
    expect(deadline).toBeTruthy();
    old.latest!.factRefs = old.latest!.factRefs.map((f) => (f.ref === deadline!.ref ? { ...f, fingerprint: "0".repeat(32) } : f));
    const p = planAsset(item, [old]);
    expect(p.decision).toBe("update");
    expect(p.targetSlug).toBe(item.slug);
    expect(p.changedRefs).toEqual([deadline!.ref]);
    expect(p.reasons[0]).toBe(`facts_changed:${deadline!.ref}`);
  });

  test("a fact added or removed also triggers an update", () => {
    const old = existingFor(item);
    old.latest!.factRefs = old.latest!.factRefs.slice(1);
    const added = planAsset(item, [old]);
    expect(added.decision).toBe("update");
    expect(added.reasons[0]).toMatch(/^facts_added:/);
    const old2 = existingFor(item);
    old2.latest!.factRefs.push({ ref: "fact:gone:deadline", fingerprint: "a".repeat(32) });
    expect(planAsset(item, [old2]).reasons[0]).toBe("facts_removed:fact:gone:deadline");
  });

  test("a retired canonical asset is never resurrected", () => {
    const p = planAsset(item, [existingFor(item, { status: "retired" })]);
    expect(p).toMatchObject({ decision: "skip", reasons: ["canonical_retired"] });
  });

  test("the canonical asset is found by entity + topic even under a different slug", () => {
    const p = planAsset(item, [existingFor(item, { slug: "legacy-slug" })]);
    expect(p.decision).toBe("skip");
    expect(p.targetSlug).toBe("legacy-slug");
  });

  test("keyword duplication: a different entity whose page says the same thing is skipped and pointed at the original", () => {
    const twin = clone(item);
    twin.slug = "new-another";
    twin.entityKey = "opportunity:another-entity";
    const p = planAsset(twin, [existingFor(item)]);
    expect(p.decision).toBe("skip");
    expect(p.reasons[0]).toBe(`keyword_duplicate_of:${item.slug}`);
    expect(p.reasons).toContain("adds_no_unique_utility");
    // a genuinely different page is created
    const other = result.items.find((i) => i.franchise === "new_opportunity" && i.draft.slug !== item.slug)!.draft;
    expect(planAsset(other, [existingFor(item)]).decision).toBe("create");
  });

  test("a dated publication is unique by its date, so two quiet days with the same wording are both created", () => {
    // two healthy no-news days: open listings exist (so there is a real inventory block) but nothing is new, changed or closing
    const far = real().filter((o) => o.deadline >= "2026-12-15");
    const e1 = compileNewsroom(input("2026-10-10", { opportunities: far })).edition;
    const e2 = compileNewsroom(input("2026-10-11", { opportunities: far })).edition;
    expect(e1.noNews && e2.noNews).toBe(true);
    expect(similarity(e1.draft.headline.text, e2.draft.headline.text)).toBeGreaterThanOrEqual(0.8);
    expect(planAsset(e2.draft, [existingFor(e1.draft)]).decision).toBe("create");
  });

  test("an asset without a Providia utility is skipped before anything else", () => {
    const prose = clone(item);
    prose.blocks = prose.blocks.map((b) => ({ ...b, type: "prose" as const, rows: [] }));
    const p = planAsset(prose, []);
    expect(p.decision).toBe("skip");
    expect(p.reasons[0]).toBe("utility_gate_failed");
  });

  test("an asset with an untraced claim is skipped even if it has utility", () => {
    const bad = clone(item);
    bad.summary = { ...bad.summary, traces: [] };
    const p = planAsset(bad, []);
    expect(p.decision).toBe("skip");
    expect(p.reasons[0]).toBe("claim_trace_failed");
    expect(p.reasons[1]).toMatch(/^claim_untraced@summary/);
  });

  test("the planner is pure: the same inputs always give the same plan", () => {
    const ex = [existingFor(item)];
    expect(planAsset(item, ex)).toEqual(planAsset(item, ex));
  });
});

test.describe("authority: utility gate", () => {
  test("a verified opportunity card passes and names its advantage", () => {
    const v = utilityGate(item);
    expect(v.ok).toBe(true);
    expect(v.advantages).toContain("opportunity_card");
  });

  test("prose alone never passes", () => {
    const d = clone(item);
    d.blocks = [{ id: "p", type: "prose", heading: { id: "p:h", kind: "label", text: "A generic essay about scholarships", traces: [] }, rows: [] }];
    const v = utilityGate(d);
    expect(v.ok).toBe(false);
    expect(v.reasons[0]).toMatch(/no structured data block/);
  });

  test("a structured block with no rows, empty cells or only demand facts does not count", () => {
    const noRows = clone(item);
    noRows.blocks = noRows.blocks.map((b) => ({ ...b, rows: [] }));
    expect(utilityGate(noRows).ok).toBe(false);
    const empty = clone(item);
    empty.blocks = [{ ...empty.blocks[0]!, rows: [{ refs: [empty.facts[0]!.ref], cells: { a: null, b: "" } }] }];
    expect(utilityGate(empty).ok).toBe(false);
    const demandOnly = clone(item);
    demandOnly.facts = [{ ...demandOnly.facts[0]!, kind: "demand_object" }];
    demandOnly.blocks = [{ ...demandOnly.blocks[0]!, rows: [{ refs: [demandOnly.facts[0]!.ref], cells: { x: "people ask" } }] }];
    const v = utilityGate(demandOnly);
    expect(v.ok).toBe(false);
    expect(v.reasons.join(" ")).toMatch(/not backed by any verified fact/);
  });

  test("an edition's table of contents is not a utility on its own", () => {
    const d = clone(result.edition.draft);
    d.blocks = d.blocks.filter((b) => b.type === "index");
    expect(utilityGate(d).ok).toBe(false);
  });
});
