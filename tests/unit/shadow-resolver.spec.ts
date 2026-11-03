import { expect, test } from "@playwright/test";
import { compareResolvers, shadowEventName, type MismatchCategory } from "../../src/domain/requirements/shadow";
import { resolveRequirements } from "../../src/domain/requirements/resolver";
import { assessReadiness } from "../../src/lib/intel/readiness";
import { opportunityLike } from "../../src/lib/context-bridge";
import { OPPORTUNITIES } from "../../src/data/opportunities";
import { buildUserContext } from "../../src/domain/context/build";
import { applicationLike } from "../../src/lib/context-bridge";
import { defaultProfile } from "../../src/lib/store";
import type { Application, VaultDoc } from "../../src/lib/store";

const vaultDoc = (type: string): VaultDoc => ({ id: `d-${type}`, name: type, type, size: 1, mime: "application/pdf", addedAt: 1, usedIn: [] });
const mkApp = (oppId: string, over: Partial<Application> = {}): Application => ({ id: "a1", oppId, status: "in-progress", createdAt: 1, updatedAt: 1, checklist: {}, statement: null, letterIds: [], submittedAt: null, csat: null, ...over });

/** Replays every real listing through legacy readiness and the new resolver for several student situations. */
function sweep(vaultTypes: string[], appOver: Partial<Application> = {}) {
  const vault = vaultTypes.map(vaultDoc);
  const found: Record<string, number> = {};
  for (const o of OPPORTUNITIES) {
    const app = mkApp(o.id, appOver);
    const ctx = buildUserContext({ profile: { ...defaultProfile, country: "NG", level: "postgraduate", fields: ["engineering"], course: "EEE", cgpa: { value: 4.2, scale: 5 } }, vault });
    const resolved = resolveRequirements({ userContext: ctx, opportunity: opportunityLike(o), application: applicationLike(app), evidence: { documents: vault.map((d) => ({ id: d.id, type: d.type })), cvExists: vaultTypes.includes("cv") } });
    const legacy = assessReadiness({ requirements: o.requirements, app, vault, letters: [], cv: undefined }).items.map((i) => ({ doc: i.doc, status: i.status }));
    for (const l of legacy) if (resolved.some((r) => r.requirement.layer === "opportunity" && r.requirement.doc === l.doc)) found.compared = (found.compared ?? 0) + 1;
    for (const m of compareResolvers(legacy, resolved)) found[m.category] = (found[m.category] ?? 0) + 1;
  }
  return found as Partial<Record<MismatchCategory | "compared", number>>;
}

test.describe("shadow mode: legacy readiness vs new resolver on every real listing", () => {
  test("nothing the legacy says is covered is ever 'missing' in the new resolver, and no requirement is 'satisfied' where legacy says missing", () => {
    for (const types of [[], ["transcript"], ["transcript", "cv", "passport", "english-test", "student-id"]]) {
      const f = sweep(types);
      expect(f.legacy_covered_new_missing ?? 0, JSON.stringify({ types, f })).toBe(0);
      expect(f.legacy_missing_new_satisfied ?? 0, JSON.stringify({ types, f })).toBe(0);
    }
  });
  test("the sweep really compares requirements (a vacuous pass would prove nothing)", () => {
    expect(sweep([]).compared ?? 0).toBeGreaterThan(50);
  });
  test("categories are plain names with no data in them", () => {
    expect(shadowEventName("legacy_covered_new_verify")).toBe("shadow_legacy_covered_new_verify");
    expect(shadowEventName("legacy_uncertain_new_satisfied").length).toBeLessThanOrEqual(40);
    expect(shadowEventName("legacy_inprogress_new_missing")).toMatch(/^[a-z0-9_]+$/);
  });
  test("an unconfirmed (verify) listing that the student holds is 'check the official page' in both systems", () => {
    const f = sweep(["transcript", "cv", "passport", "english-test", "student-id"]);
    expect(f.legacy_uncertain_new_satisfied ?? 0).toBe(0);
  });
});
