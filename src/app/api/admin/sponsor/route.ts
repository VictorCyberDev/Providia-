import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";

export const dynamic = "force-dynamic";

/** Sponsored Plus: organisation → deal → seats → assignment. A sponsored person has Plus access with source "sponsored" and is NOT personally paid. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const [orgs, deals, seats] = await Promise.all([g.db.from("sponsor_orgs").select("id, name, country, kind, created_at").order("created_at", { ascending: false }).limit(200), g.db.from("sponsor_deals").select("id, org_id, seats, starts_at, expires_at, status, currency, amount_minor, payment_reference").order("created_at", { ascending: false }).limit(200), g.db.from("sponsor_seats").select("deal_id, status").limit(50000)]);
  const used = new Map<string, { assigned: number; active: number }>();
  for (const s of seats.data ?? []) {
    const u = used.get(s.deal_id as string) ?? { assigned: 0, active: 0 };
    if (s.status === "assigned" || s.status === "active") u.assigned++;
    if (s.status === "active") u.active++;
    used.set(s.deal_id as string, u);
  }
  return Response.json({ orgs: orgs.data ?? [], deals: (deals.data ?? []).map((d) => ({ ...d, assigned: used.get(d.id as string)?.assigned ?? 0, active: used.get(d.id as string)?.active ?? 0 })) }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const actor = g.userId ?? "admin";
  const str = (k: string, max = 200) => (typeof b?.[k] === "string" ? (b[k] as string).trim().slice(0, max) : "");
  const bad = (reason: string, status = 400) => Response.json({ reason }, { status, headers: noStore });
  switch (b?.op) {
    case "org": {
      if (!str("name")) return bad("name-required");
      const country = str("country", 2).toUpperCase();
      const { data, error } = await g.db.from("sponsor_orgs").insert({ name: str("name"), country: /^[A-Z]{2}$/.test(country) ? country : null, kind: str("kind", 60) || null }).select("id").single();
      if (error) return bad("error", 500);
      await audit(g.db, actor, "sponsor_org_create", "sponsor_org", data.id as string);
      return Response.json({ ok: true, id: data.id }, { headers: noStore });
    }
    case "deal": {
      const seats = Math.round(Number(b.seats));
      const expires = Date.parse(str("expiresAt", 40));
      if (!/^[0-9a-f-]{36}$/.test(str("orgId", 40)) || !(seats > 0) || !Number.isFinite(expires) || expires <= Date.now()) return bad("invalid-deal");
      const { data, error } = await g.db.from("sponsor_deals").insert({ org_id: str("orgId", 40), seats, expires_at: new Date(expires).toISOString(), status: "active", payment_reference: str("paymentReference", 80) || null, currency: str("currency", 3).toUpperCase() || null, amount_minor: Number.isFinite(Number(b.amountMinor)) && Number(b.amountMinor) >= 0 ? Math.round(Number(b.amountMinor)) : null }).select("id").single();
      if (error) return bad("error", 500);
      await audit(g.db, actor, "sponsor_deal_create", "sponsor_deal", data.id as string, { seats });
      return Response.json({ ok: true, id: data.id }, { headers: noStore });
    }
    case "assign": {
      const email = str("email", 200).toLowerCase();
      const dealId = str("dealId", 40);
      if (!/^[0-9a-f-]{36}$/.test(dealId) || !email.includes("@")) return bad("invalid");
      const { data: deal } = await g.db.from("sponsor_deals").select("id, seats, expires_at, status").eq("id", dealId).maybeSingle();
      if (!deal || deal.status !== "active" || Date.parse(deal.expires_at as string) <= Date.now()) return bad("deal-not-active", 409);
      const { count } = await g.db.from("sponsor_seats").select("*", { count: "exact", head: true }).eq("deal_id", dealId).in("status", ["assigned", "active"]);
      if ((count ?? 0) >= (deal.seats as number)) return bad("no-seats-left", 409);
      let userId: string | null = null;
      for (let pg = 1; pg < 40 && !userId; pg++) {
        const { data } = await g.db.auth.admin.listUsers({ page: pg, perPage: 1000 });
        userId = data?.users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
        if ((data?.users.length ?? 0) < 1000) break;
      }
      if (!userId) return bad("no-such-account", 404);
      const { error } = await g.db.from("sponsor_seats").upsert({ deal_id: dealId, user_id: userId, status: "active", assigned_at: new Date().toISOString(), activated_at: new Date().toISOString() }, { onConflict: "deal_id,user_id" });
      if (error) return bad("error", 500);
      // Access, not payment: source "sponsored" with the deal's expiry. A person with longer paid time keeps it (is_plus reads both).
      await g.db.from("profiles").update({ plan: "plus", plus_source: "sponsored", plus_until: deal.expires_at }).eq("id", userId);
      await audit(g.db, actor, "sponsor_seat_assign", "sponsor_deal", dealId, { userId });
      return Response.json({ ok: true }, { headers: noStore });
    }
    case "revoke": {
      const dealId = str("dealId", 40);
      const userId = str("userId", 40);
      if (!/^[0-9a-f-]{36}$/.test(dealId) || !/^[0-9a-f-]{36}$/.test(userId)) return bad("invalid");
      await g.db.from("sponsor_seats").update({ status: "revoked" }).eq("deal_id", dealId).eq("user_id", userId);
      await g.db.from("profiles").update({ plan: "free", plus_source: null, plus_until: null }).eq("id", userId).eq("plus_source", "sponsored");
      await audit(g.db, actor, "sponsor_seat_revoke", "sponsor_deal", dealId, { userId });
      return Response.json({ ok: true }, { headers: noStore });
    }
    default:
      return bad("bad-op");
  }
}
