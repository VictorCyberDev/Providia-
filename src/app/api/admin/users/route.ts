import { adminOnly, noStore } from "@/lib/admin-server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";

/**
 * Admin: people.
 *   GET  ?q=  → accounts (newest first), with plan, country, sign-in method and last sign-in
 *   POST { userId, action: "plus-on" | "plus-off", days? } → give or remove Plus (source "admin")
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().toLowerCase();
  const users: Array<{ id: string; email?: string; created_at: string; last_sign_in_at?: string | null; app_metadata: { provider?: string } }> = [];
  for (let page = 1; page < 20; page++) {
    const { data } = await g.db.auth.admin.listUsers({ page, perPage: 1000 });
    users.push(...(data?.users ?? []));
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const { data: profiles } = await g.db.from("profiles").select("id, full_name, country, level, institution, plan, plus_until, plus_source, paid_until");
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const rows = users
    .map((u) => {
      const p = byId.get(u.id);
      // Same rule as is_plus(): trial/referral/admin Plus, or paid (Paystack) time still running.
      const paid = Boolean(p?.paid_until && Date.parse(p.paid_until as string) > Date.now());
      const plus = (p?.plan === "plus" && (!p.plus_until || Date.parse(p.plus_until as string) > Date.now())) || paid;
      return {
        id: u.id,
        email: u.email ?? "",
        name: (p?.full_name as string) ?? "",
        country: (p?.country as string) ?? "",
        level: (p?.level as string) ?? "",
        institution: (p?.institution as string) ?? "",
        method: u.app_metadata?.provider ?? "email",
        createdAt: u.created_at,
        lastSignIn: u.last_sign_in_at ?? null,
        plus,
        plusUntil: p?.plan === "plus" && !p.plus_until ? null : (([p?.plus_until, p?.paid_until].filter(Boolean) as string[]).sort().at(-1) ?? null),
        plusSource: paid && !(p?.plan === "plus" && !p.plus_until) ? "paystack" : ((p?.plus_source as string) ?? null),
        admin: isConfirmedAdmin(u),
      };
    })
    .filter((r) => !q || r.email.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.institution.toLowerCase().includes(q))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 200);
  return Response.json({ users: rows, total: users.length }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as { userId?: string; action?: string; days?: number } | null;
  if (!b?.userId || !/^[0-9a-f-]{36}$/.test(b.userId) || !["plus-on", "plus-off"].includes(b.action ?? "")) return Response.json({ reason: "bad-request" }, { status: 400 });
  const days = Math.max(0, Math.min(3650, Math.round(Number(b.days) || 0)));
  const patch =
    b.action === "plus-on"
      ? { plan: "plus", plus_until: days ? new Date(Date.now() + days * 86_400_000).toISOString() : null, plus_source: "admin" }
      : { plan: "free", plus_until: null, plus_source: null };
  const { data, error } = await g.db.from("profiles").update(patch).eq("id", b.userId).select("id");
  if (error) return Response.json({ reason: "error" }, { status: 500 });
  if (!data?.length) {
    const { error: e2 } = await g.db.from("profiles").insert({ id: b.userId, ...patch });
    if (e2) return Response.json({ reason: "no-profile" }, { status: 404 });
  }
  return Response.json({ ok: true }, { headers: noStore });
}
