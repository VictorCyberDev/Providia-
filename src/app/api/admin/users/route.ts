import { adminOnly, noStore } from "@/lib/admin-server";
import { isConfirmedAdmin } from "@/lib/security/admin-identity";
import { commercialState, isRealActivePayer, type PaymentFact } from "@/domain/commercial/entitlement";

/**
 * Admin: people.
 *   GET  ?q=  → accounts (newest first), with plan, country, sign-in method and last sign-in
 *   POST { userId, action: "plus-on" | "plus-off", days? } → give or remove Plus (source "admin")
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const sp = new URL(request.url).searchParams;
  const q = (sp.get("q") ?? "").trim().toLowerCase();
  // Drilldown filters (cards on Command link here): access=plus|free, source=<entitlement source>, payer=1 (real active payers), country=<ISO or "unknown">, since=<days>.
  const fAccess = sp.get("access");
  const fSource = sp.get("source");
  const fPayer = sp.get("payer") === "1";
  const fCountry = sp.get("country");
  const fSince = Math.max(0, Math.min(3650, Number(sp.get("since")) || 0));
  const page = Math.max(1, Math.round(Number(sp.get("page")) || 1));
  const PER = 50;
  const users: Array<{ id: string; email?: string; created_at: string; last_sign_in_at?: string | null; app_metadata: { provider?: string } }> = [];
  for (let pg = 1; pg < 20; pg++) {
    const { data } = await g.db.auth.admin.listUsers({ page: pg, perPage: 1000 });
    users.push(...(data?.users ?? []));
    if ((data?.users.length ?? 0) < 1000) break;
  }
  const { data: profiles } = await g.db.from("profiles").select("id, full_name, country, level, institution, plan, plus_until, plus_source, paid_until");
  const { data: payRows } = await g.db.from("payments").select("user_id, status, amount_kobo, currency, paid_at, refunded_at");
  const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
  const paysBy = new Map<string, PaymentFact[]>();
  for (const r of payRows ?? []) paysBy.set(r.user_id as string, [...(paysBy.get(r.user_id as string) ?? []), r as PaymentFact]);
  const sinceMs = fSince ? Date.now() - fSince * 86_400_000 : 0;
  const all = users
    .map((u) => {
      const p = byId.get(u.id);
      const c = commercialState(p ? { plan: p.plan as string | null, plus_until: p.plus_until as string | null, plus_source: p.plus_source as string | null, paid_until: p.paid_until as string | null } : null, paysBy.get(u.id) ?? []);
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
        plus: c.accessPlan === "plus",
        plusUntil: c.currentExpiry,
        plusSource: c.entitlementSource,
        entitlementStatus: c.entitlementStatus,
        personallyPaid: c.personallyPaid,
        realActivePayer: isRealActivePayer(c),
        verifiedRevenueMinor: c.verifiedRevenueMinor,
        admin: isConfirmedAdmin(u),
      };
    })
    .filter((r) => !q || r.email.toLowerCase().includes(q) || r.name.toLowerCase().includes(q) || r.institution.toLowerCase().includes(q))
    .filter((r) => !fAccess || (fAccess === "plus") === r.plus)
    .filter((r) => !fSource || r.plusSource === fSource)
    .filter((r) => !fPayer || r.realActivePayer)
    .filter((r) => !fCountry || (fCountry === "unknown" ? !r.country : r.country === fCountry))
    .filter((r) => !sinceMs || Date.parse(r.createdAt) >= sinceMs)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return Response.json({ users: all.slice((page - 1) * PER, page * PER), total: users.length, matched: all.length, page, perPage: PER }, { headers: noStore });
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
