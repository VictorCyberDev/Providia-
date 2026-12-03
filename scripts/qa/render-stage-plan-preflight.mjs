import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const token = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
function origin(value, suffix) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    const host = url.hostname.slice(0, -suffix.length);
    return url.origin === value && url.protocol === "https:" && url.hostname.endsWith(suffix) &&
      token.test(host) ? url.origin : null;
  } catch {
    return null;
  }
}

/** Metadata only. This never creates, deploys, calls a provider or reads secrets. */
export function reviewPlan(plan, now = Date.now()) {
  const p = plan && typeof plan === "object" ? plan : {};
  const blockers = [];
  const require = (passed, reason) => { if (!passed) blockers.push(reason); };
  const productionRender = origin(p.productionRenderOrigin, ".onrender.com");
  const stageRender = origin(p.stageRenderOrigin, ".onrender.com");
  const productionDB = origin(p.productionSupabaseOrigin, ".supabase.co");
  const stageDB = origin(p.stageSupabaseOrigin, ".supabase.co");
  require(Boolean(productionRender && stageRender && productionRender !== stageRender), "render-isolation");
  require(Boolean(productionDB && stageDB && productionDB !== stageDB), "supabase-isolation");
  require(p.renderPlan === "free" && p.supabasePlan === "free", "free-plans");
  require(p.autoDeploy === false && p.useProductionData === false &&
    typeof p.stageBranch === "string" && /^verify\/[a-z0-9][a-z0-9/-]+$/.test(p.stageBranch) &&
    p.stageBranch !== p.productionBranch, "branch-data-isolation");
  require(p.productionBillingRiskReviewed === true, "billing-risk-review");
  const observed = typeof p.usageObservedAt === "string" && /^\d{4}-\d\d-\d\dT/.test(p.usageObservedAt)
    ? Date.parse(p.usageObservedAt) : NaN;
  require(Number.isFinite(observed) && observed <= now && now - observed <= 3_600_000,
    "fresh-workspace-usage");
  const projected = p.stageWindowHours + p.productionReserveHours;
  require(Number.isFinite(p.remainingFreeHours) && p.remainingFreeHours <= 750 &&
    Number.isFinite(p.stageWindowHours) && p.stageWindowHours > 0 && p.stageWindowHours <= 2 &&
    Number.isFinite(p.productionReserveHours) && p.productionReserveHours > 0 &&
    p.remainingFreeHours > projected, "reserve-workspace-hours");
  require(p.smokeAndShutdownPlan === true && p.stageRobotsNoIndex === true, "containment-plan");
  return { readyForManualReview: blockers.length === 0, blockers };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.argv.length, 3);
    const result = reviewPlan(JSON.parse(readFileSync(process.argv[2], "utf8")));
    console.log(JSON.stringify(result));
    process.exitCode = result.readyForManualReview ? 0 : 1;
  } catch {
    console.error("Expected one valid metadata-only JSON file. No values printed.");
    process.exitCode = 2;
  }
}
