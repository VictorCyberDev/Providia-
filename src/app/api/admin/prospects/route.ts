import { adminOnly, noStore } from "@/lib/admin-server";
import { STAGES, PROSPECT_TYPES } from "@/domain/growth/prospect";

export const dynamic = "force-dynamic";

/** Prospects (leads) list: ?stage= &type= &country= &q= &page=. Server-side filtering and pagination. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const sp = new URL(request.url).searchParams;
  const per = 50;
  const page = Math.max(1, Math.round(Number(sp.get("page")) || 1));
  let q = g.db.from("growth_prospects").select("id, prospect_type, name, organization, country, stage, confidence, next_action, contact_public, updated_at, suppressed", { count: "exact" });
  const stage = sp.get("stage");
  const type = sp.get("type");
  const country = sp.get("country");
  const text = (sp.get("q") ?? "").trim().replace(/[%,()]/g, " ").slice(0, 60);
  if (stage && (STAGES as readonly string[]).includes(stage)) q = q.eq("stage", stage);
  if (type && (PROSPECT_TYPES as readonly string[]).includes(type)) q = q.eq("prospect_type", type);
  if (country && /^[A-Za-z]{2}$/.test(country)) q = q.eq("country", country.toUpperCase());
  if (text) q = q.or(`name.ilike.%${text}%,organization.ilike.%${text}%`);
  const { data, count } = await q.order("updated_at", { ascending: false }).range((page - 1) * per, page * per - 1);
  const { data: all } = await g.db.from("growth_prospects").select("stage").limit(20000);
  const byStage: Record<string, number> = {};
  for (const r of all ?? []) byStage[r.stage as string] = (byStage[r.stage as string] ?? 0) + 1;
  return Response.json({ items: data ?? [], total: count ?? 0, page, perPage: per, byStage }, { headers: noStore });
}
