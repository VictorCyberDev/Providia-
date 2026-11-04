/**
 * Growth Run completion contract.
 *
 * This is a fail-closed business gate, separate from a scheduler's successful
 * invocation. Never mark a Growth Run completed based on a returned report.
 */
export type GrowthLane = "opportunity" | "regional_acquisition" | "commercial" | "ambassador" | "intervention";
export type Evidence = { id: string; verified: boolean; published?: boolean; region?: string; stage?: string; qualified?: boolean; executed?: boolean };
export type GrowthRunEvidence = {
  opportunities: Evidence[];
  acquisitionAssets: Evidence[];
  commercialDossiers: Evidence[];
  ambassadors: Evidence[];
  interventions: Evidence[];
};
export type GrowthGateResult = {
  complete: boolean;
  missing: GrowthLane[];
  counts: Record<GrowthLane, number>;
};
export function evaluateGrowthRun(e: GrowthRunEvidence): GrowthGateResult {
  const counts: Record<GrowthLane, number> = {
    opportunity: e.opportunities.filter(x => x.verified && x.published && !!x.id).length,
    regional_acquisition: new Set(e.acquisitionAssets.filter(x => x.verified && x.published && !!x.id).map(x => x.region?.toLowerCase()).filter(x => ["africa","europe","americas"].includes(x ?? ""))).size,
    commercial: e.commercialDossiers.filter(x => x.verified && x.qualified && x.stage === "ready_for_review" && !!x.id).length,
    ambassador: e.ambassadors.filter(x => x.verified && x.qualified && !!x.id).length,
    intervention: e.interventions.filter(x => x.verified && x.executed && !!x.id).length
  };
  const missing: GrowthLane[] = [];
  if (counts.opportunity < 1) missing.push("opportunity");
  if (counts.regional_acquisition < 3) missing.push("regional_acquisition");
  if (counts.commercial !== 5) missing.push("commercial");
  if (counts.ambassador < 1) missing.push("ambassador");
  if (counts.intervention < 1) missing.push("intervention");
  return { complete: missing.length === 0, missing, counts };
}
