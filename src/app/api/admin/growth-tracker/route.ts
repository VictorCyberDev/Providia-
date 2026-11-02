import { adminOnly, noStore } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;

  const [
    { data: goal },
    { data: latestRun },
    { data: metric },
    { data: engines },
    { data: competitors },
    { data: competitorSignals },
    { data: tools },
    { data: missionTemplates },
    credentialCount,
  ] = await Promise.all([
    g.db.from("growth_goals").select("*").eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_runs").select("id,run_key,status,started_at,updated_at,completed_at,steps_done,error").eq("operator_label", "chatgpt-growth-tracker").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_daily_metrics").select("*").order("snapshot_date", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_engine_registry").select("id,engine_key,name,portfolio,product,market,channel,funnel_stage,status,expected_signup_value,expected_plus_value,execution_cost,confidence,manual_weight,observed_conversion_rate,last_run_at,verdict,next_action").order("portfolio").order("engine_key"),
    g.db.from("growth_competitors").select("id,slug,name,category,status,homepage_url").order("status").order("name"),
    g.db.from("growth_competitor_observations").select("id,competitor_id,signal_type,headline,impact_hypothesis,response_action,confidence,status,observed_at").order("observed_at", { ascending: false }).limit(12),
    g.db.from("growth_tool_definitions").select("id,slug,name,description,category,status,product_target,conversion_goal,engine_id").order("name"),
    g.db.from("ambassador_mission_templates").select("id,mission_key,name,objective,target_metric,default_target,points,status,engine_id").order("points", { ascending: false }),
    g.db.from("external_credentials").select("id", { count: "exact", head: true }),
  ]);

  let artifacts: unknown[] = [];
  let prospects: unknown[] = [];
  let allocations: unknown[] = [];
  if (latestRun?.id) {
    const [a, p, al] = await Promise.all([
      g.db.from("growth_run_artifacts").select("id,lane,artifact_type,artifact_id,region,status,objective,predicted_signups,predicted_plus,actual_signups,actual_plus,revenue_minor,metadata,created_at,engine_id").eq("run_id", latestRun.id).order("created_at", { ascending: true }),
      g.db.from("growth_prospects").select("id,prospect_type,name,organization,country,role,confidence,why_fit,proposed_offer,sponsored_seat_angle,estimated_value_minor,follow_up_angle,draft_subject,draft_body,contact_public,stage,created_at,engine_id").eq("growth_run_id", latestRun.id).order("created_at", { ascending: true }),
      g.db.from("growth_allocations").select("id,engine_id,rank,score,capacity_share,action,rationale,expected_signups,expected_plus,expected_revenue_minor,status,result").eq("run_id", latestRun.id).order("rank", { ascending: true }),
    ]);
    artifacts = a.data ?? [];
    prospects = p.data ?? [];
    allocations = al.data ?? [];
  }

  const byLane = (artifacts as Array<{ lane: string }>).reduce<Record<string, number>>((acc, x) => {
    acc[x.lane] = (acc[x.lane] ?? 0) + 1;
    return acc;
  }, {});

  const engineRows = engines ?? [];
  const portfolioCounts = engineRows.reduce<Record<string, number>>((acc, x) => {
    acc[x.portfolio] = (acc[x.portfolio] ?? 0) + 1;
    return acc;
  }, {});
  const productCounts = engineRows.reduce<Record<string, number>>((acc, x) => {
    acc[x.product] = (acc[x.product] ?? 0) + 1;
    return acc;
  }, {});
  const competitorById = new Map((competitors ?? []).map((x) => [x.id, x]));
  const signals = (competitorSignals ?? []).map((x) => ({ ...x, competitor: competitorById.get(x.competitor_id) ?? null }));

  return Response.json({
    goal,
    latestRun,
    metric,
    artifacts,
    prospects,
    byLane,
    engines: engineRows,
    portfolioCounts,
    productCounts,
    allocations,
    competitors: competitors ?? [],
    competitorSignals: signals,
    tools: tools ?? [],
    missionTemplates: missionTemplates ?? [],
    externalCredentialCount: credentialCount.count ?? 0,
  }, { headers: noStore });
}
