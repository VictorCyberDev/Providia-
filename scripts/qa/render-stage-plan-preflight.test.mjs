import test from "node:test";
import assert from "node:assert/strict";
import { reviewPlan } from "./render-stage-plan-preflight.mjs";

const now = Date.parse("2026-12-03T14:05:00Z");
const fixture = {
  productionRenderOrigin: "https://live-fixture.onrender.com",
  stageRenderOrigin: "https://qa-fixture.onrender.com",
  productionSupabaseOrigin: "https://prod-fixture.supabase.co",
  stageSupabaseOrigin: "https://stage-fixture.supabase.co",
  renderPlan: "free", supabasePlan: "free",
  stageBranch: "verify/release-qa", productionBranch: "main",
  autoDeploy: false, useProductionData: false, productionBillingRiskReviewed: true,
  usageObservedAt: "2026-12-03T14:00:00Z", remainingFreeHours: 500, stageWindowHours: 2,
  productionReserveHours: 480, smokeAndShutdownPlan: true, stageRobotsNoIndex: true,
};
const check = (patch, blocker) => assert.ok(reviewPlan({...fixture,...patch},now).blockers.includes(blocker));
test("isolated free fixture is eligible for manual review only", () =>
  assert.deepEqual(reviewPlan(fixture, now), {readyForManualReview:true,blockers:[]}));
test("missing plan never passes", () => assert.equal(reviewPlan(null, now).readyForManualReview,false));
test("same Render service is blocked", () => check({stageRenderOrigin: fixture.productionRenderOrigin}, "render-isolation"));
test("same Supabase project is blocked", () => check({stageSupabaseOrigin: fixture.productionSupabaseOrigin}, "supabase-isolation"));
test("lookalike, path, or user info in origins rejected", () => {
  for (const s of ["https://qa.onrender.com.bad.invalid", "https://qa.onrender.com/", "https://foo@qa.onrender.com"]) check({stageRenderOrigin:s},"render-isolation");
});
test("paid plan and wrong branch or data are blocked", () => {
  check({supabasePlan:"pro"},"free-plans");
  check({stageBranch:"main"},"branch-data-isolation");
  check({stageBranch:"verify/release-qa",productionBranch:"verify/release-qa"},"branch-data-isolation");
  check({useProductionData:true},"branch-data-isolation");
  check({autoDeploy:true},"branch-data-isolation");
});
test("fresh usage and strict positive reserve are required", () => {
  check({usageObservedAt:"2026-12-03T13:04:00Z"},"fresh-workspace-usage");
  check({usageObservedAt:"2026-12-03T14:06:00Z"},"fresh-workspace-usage");
  check({remainingFreeHours:482},"reserve-workspace-hours");
  check({remainingFreeHours:"500"},"reserve-workspace-hours");
  check({productionReserveHours:0},"reserve-workspace-hours");
});
test("explicit billing and containment review mandatory", () => {
  check({productionBillingRiskReviewed:false},"billing-risk-review");
  check({stageRobotsNoIndex:false},"containment-plan");
  check({smokeAndShutdownPlan:false},"containment-plan");
});
