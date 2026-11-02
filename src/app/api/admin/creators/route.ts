import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";

export const dynamic = "force-dynamic";

/** Creators: independent of ambassadors. GET lists; POST {op:"create"|"status"|"rate"}. A creator earns only from verified payments, at the rate set here. */
export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const { data } = await g.db.from("creators").select("id, name, platform, profile_url, country, audience_size, audience_evidence, status, code, commission_bps, created_at").order("created_at", { ascending: false }).limit(300);
  const codes = (data ?? []).map((c) => c.code as string).filter(Boolean);
  const stats = new Map<string, { signups: number; paid: number }>();
  if (codes.length) {
    const { data: t } = await g.db.from("signup_attribution").select("user_id, first_ref").in("first_ref", codes).limit(20000);
    const ids = (t ?? []).map((x) => x.user_id as string);
    const paid = ids.length ? new Set(((await g.db.from("payments").select("user_id").eq("status", "success").is("refunded_at", null).in("user_id", ids)).data ?? []).map((p) => p.user_id as string)) : new Set<string>();
    for (const x of t ?? []) {
      const s = stats.get(x.first_ref as string) ?? { signups: 0, paid: 0 };
      s.signups++;
      if (paid.has(x.user_id as string)) s.paid++;
      stats.set(x.first_ref as string, s);
    }
  }
  return Response.json({ creators: (data ?? []).map((c) => ({ ...c, signups: stats.get(c.code as string)?.signups ?? 0, paidReferrals: stats.get(c.code as string)?.paid ?? 0 })) }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const actor = g.userId ?? "admin";
  const s = (k: string, max = 200) => (typeof b?.[k] === "string" ? (b[k] as string).trim().slice(0, max) : "");
  const bad = (r: string, status = 400) => Response.json({ reason: r }, { status, headers: noStore });
  if (b?.op === "create") {
    if (!s("name")) return bad("name-required");
    const url = s("profileUrl", 300);
    const country = s("country", 2).toUpperCase();
    const code = s("code", 24).toLowerCase();
    const { data, error } = await g.db.from("creators").insert({ name: s("name"), platform: s("platform", 60) || null, profile_url: /^https?:\/\//.test(url) ? url : null, country: /^[A-Z]{2}$/.test(country) ? country : null, audience_size: Number.isFinite(Number(b.audienceSize)) && Number(b.audienceSize) >= 0 ? Math.round(Number(b.audienceSize)) : null, audience_evidence: s("audienceEvidence", 400) || null, code: /^[a-z0-9]{4,24}$/.test(code) ? code : null }).select("id").single();
    if (error) return bad(error.code === "23505" ? "code-taken" : "error", error.code === "23505" ? 409 : 500);
    await audit(g.db, actor, "creator_create", "creator", data.id as string);
    return Response.json({ ok: true, id: data.id }, { headers: noStore });
  }
  const id = s("id", 40);
  if (!/^[0-9a-f-]{36}$/.test(id)) return bad("bad-id");
  if (b?.op === "status" && ["prospect", "invited", "applied", "active", "paused", "rejected"].includes(s("status", 20))) {
    await g.db.from("creators").update({ status: s("status", 20) }).eq("id", id);
    await audit(g.db, actor, "creator_status", "creator", id, { status: s("status", 20) });
    return Response.json({ ok: true }, { headers: noStore });
  }
  if (b?.op === "rate") {
    const bps = Math.round(Number(b.commissionBps));
    if (!(bps >= 0 && bps <= 5000)) return bad("bad-rate");
    await g.db.from("creators").update({ commission_bps: bps }).eq("id", id);
    await audit(g.db, actor, "creator_rate", "creator", id, { bps });
    return Response.json({ ok: true }, { headers: noStore });
  }
  return bad("bad-op");
}
