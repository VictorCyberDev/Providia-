import { adminOnly, noStore } from "@/lib/admin-server";
import { listUsers } from "@/lib/growth-os/metrics";

export const dynamic = "force-dynamic";

/** Campus nodes from DECLARED institution only (profiles.institution). Membership is never inferred from email domains or location. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const [users, prof, apps, enr, goals] = await Promise.all([listUsers(g.db), g.db.from("profiles").select("id, institution, country").not("institution", "is", null).limit(20000), g.db.from("applications").select("user_id").limit(20000), g.db.from("learn_enrollments").select("user_id").limit(20000), g.db.from("career_goals").select("user_id").is("archived_at", null).limit(20000)]);
  const created = new Map(users.map((u) => [u.id, Date.parse(u.created_at)]));
  const active = new Set([...(apps.data ?? []), ...(enr.data ?? []), ...(goals.data ?? [])].map((r) => r.user_id as string));
  const by = new Map<string, { institution: string; country: string; users: number; new7: number; activated: number }>();
  for (const p of prof.data ?? []) {
    const name = String(p.institution ?? "").trim();
    if (!name) continue;
    const k = name.toLowerCase();
    const r = by.get(k) ?? { institution: name, country: (p.country as string) || "", users: 0, new7: 0, activated: 0 };
    r.users++;
    if ((created.get(p.id as string) ?? 0) >= Date.now() - 7 * 86_400_000) r.new7++;
    if (active.has(p.id as string)) r.activated++;
    by.set(k, r);
  }
  const rows = [...by.values()].sort((a, b) => b.users - a.users).slice(0, 200).map((r) => ({ ...r, recommendation: r.users >= 10 && r.activated / r.users >= 0.3 ? "Density is building: recruit an ambassador and research the careers office." : r.users >= 10 ? "Users but low activation: improve the first-session flow for this campus." : "Too few users to act on." }));
  return Response.json({ campuses: rows, note: "Based on the institution users typed in their profile." }, { headers: noStore });
}
