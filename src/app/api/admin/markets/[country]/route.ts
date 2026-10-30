import { adminOnly, noStore } from "@/lib/admin-server";
import { gather } from "@/lib/growth-os/metrics";
import { scoreMarket } from "@/domain/growth/markets";

export const dynamic = "force-dynamic";

/** One market's operating room. ?engaged=1 narrows to activated users. Returns ids for drilldown into /admin/users/[id]; no emails here. */
export async function GET(request: Request, ctx: { params: Promise<{ country: string }> }) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { country: raw } = await ctx.params;
  const country = raw.toLowerCase() === "unknown" ? "unknown" : raw.toUpperCase();
  if (country !== "unknown" && !/^[A-Z]{2}$/.test(country)) return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });
  const engagedOnly = new URL(request.url).searchParams.get("engaged") === "1";
  const d = await gather(g.db);
  const facts = d.markets.find((m) => m.country === country);
  const members = d.users.filter((u) => u.country === country && (!engagedOnly || u.activated));
  const [pros, ambs, orgs] = await Promise.all([
    country === "unknown" ? { data: [] } : g.db.from("growth_prospects").select("id, name, prospect_type, stage").eq("country", country).limit(50),
    g.db.from("ambassadors").select("*", { count: "exact", head: true }),
    country === "unknown" ? { data: [] } : g.db.from("sponsor_orgs").select("id, name").eq("country", country).limit(50),
  ]);
  return Response.json(
    {
      country,
      facts: facts ?? null,
      score: facts ? scoreMarket(facts) : null,
      users: members.sort((a, b) => b.created - a.created).slice(0, 100).map((u) => ({ id: u.id, createdAt: new Date(u.created).toISOString(), activated: u.activated, returned: u.returned, payer: u.payer })),
      memberCount: members.length,
      leads: (pros as { data: unknown[] | null }).data ?? [],
      organizations: (orgs as { data: unknown[] | null }).data ?? [],
      ambassadorsTotal: ambs.count ?? 0,
      note: "Ambassadors are not yet tagged by country, so only the global total is shown.",
    },
    { headers: noStore },
  );
}
