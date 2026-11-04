import { test, expect } from "@playwright/test";
import { evaluateGrowthRun, type GrowthRunEvidence } from "../../lib/growth/run-completion-gates";
const empty = (): GrowthRunEvidence => ({ opportunities: [], acquisitionAssets: [], commercialDossiers: [], ambassadors: [], interventions: [] });
test("an empty run is never complete", () => {
 const result = evaluateGrowthRun(empty());
 expect(result.complete).toBe(false);
 expect(result.missing).toHaveLength(5);
});
test("all five evidence-backed gates must pass", () => {
 const e = empty();
 e.opportunities.push({ id: "o1", verified: true, published: true });
 for (const region of ["africa", "europe", "americas"]) e.acquisitionAssets.push({ id: region, region, verified: true, published: true });
 for (let i = 0; i < 5; i++) e.commercialDossiers.push({ id: String(i), verified: true, qualified: true, stage: "ready_for_review" });
 e.ambassadors.push({ id: "a1", verified: true, qualified: true });
 e.interventions.push({ id: "i1", verified: true, executed: true });
 expect(evaluateGrowthRun(e).complete).toBe(true);
 e.commercialDossiers[0].verified = false;
 expect(evaluateGrowthRun(e).missing).toContain("commercial");
});
test("unpublished content and recommendations do not count", () => {
 const e = empty();
 e.opportunities.push({ id: "draft", verified: true, published: false });
 e.interventions.push({ id: "recommendation", verified: true, executed: false });
 expect(evaluateGrowthRun(e).counts.opportunity).toBe(0);
 expect(evaluateGrowthRun(e).counts.intervention).toBe(0);
});
