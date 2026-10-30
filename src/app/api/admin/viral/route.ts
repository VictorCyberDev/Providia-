import { adminOnly, noStore } from "@/lib/admin-server";

export const dynamic = "force-dynamic";

/** Viral assets: generated → shared → viewed → CTA clicks, then signups whose first touch was the passport campaign. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const [assets, events, signups] = await Promise.all([
    g.db.from("viral_assets").select("*", { count: "exact", head: true }).is("revoked_at", null),
    g.db.from("viral_events").select("event").limit(200000),
    g.db.from("signup_attribution").select("user_id").eq("first_campaign", "opportunity_passport").limit(20000),
  ]);
  const c: Record<string, number> = {};
  for (const e of events.data ?? []) c[e.event as string] = (c[e.event as string] ?? 0) + 1;
  const ids = (signups.data ?? []).map((s) => s.user_id as string);
  const [enr, apps] = ids.length ? await Promise.all([g.db.from("learn_enrollments").select("user_id").in("user_id", ids), g.db.from("applications").select("user_id").in("user_id", ids)]) : [{ data: [] }, { data: [] }];
  const activated = new Set([...(enr.data ?? []), ...(apps.data ?? [])].map((r) => r.user_id as string)).size;
  const pays = ids.length ? await g.db.from("payments").select("user_id").eq("status", "success").is("refunded_at", null).in("user_id", ids) : { data: [] };
  return Response.json({ byKind: [{ kind: "opportunity_passport", generated: assets.count ?? 0, shares: c.shared ?? 0, views: c.viewed ?? 0, ctaClicks: c.cta_clicked ?? 0, signups: ids.length, activated, paid: new Set((pays.data ?? []).map((p) => p.user_id)).size }] }, { headers: noStore });
}
