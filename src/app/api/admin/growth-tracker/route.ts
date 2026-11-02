import { adminOnly, noStore } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;

  const [{ data: goal }, { data: latestRun }, { data: metric }] = await Promise.all([
    g.db.from("growth_goals").select("*").eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_runs").select("id,run_key,status,started_at,updated_at,completed_at,steps_done,error").eq("operator_label", "chatgpt-growth-tracker").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    g.db.from("growth_daily_metrics").select("*").order("snapshot_date", { ascending: false }).limit(1).maybeSingle(),
  ]);

  let artifacts: unknown[] = [];
  let prospects: unknown[] = [];
  if (latestRun?.id) {
    const [a, p] = await Promise.all([
      g.db.from("growth_run_artifacts").select("id,lane,artifact_type,artifact_id,region,status,objective,predicted_signups,predicted_plus,actual_signups,actual_plus,revenue_minor,metadata,created_at").eq("run_id", latestRun.id).order("created_at", { ascending: true }),
      g.db.from("growth_prospects").select("id,prospect_type,name,organization,country,role,confidence,why_fit,proposed_offer,sponsored_seat_angle,estimated_value_minor,follow_up_angle,draft_subject,draft_body,contact_public,stage,created_at").eq("growth_run_id", latestRun.id).order("created_at", { ascending: true }),
    ]);
    artifacts = a.data ?? [];
    prospects = p.data ?? [];
  }

  const byLane = (artifacts as Array<{ lane: string }>).reduce<Record<string, number>>((acc, x) => {
    acc[x.lane] = (acc[x.lane] ?? 0) + 1;
    return acc;
  }, {});

  return Response.json({ goal, latestRun, metric, artifacts, prospects, byLane }, { headers: noStore });
}
