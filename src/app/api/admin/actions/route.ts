import { adminOnly, noStore } from "@/lib/admin-server";
import { audit } from "@/lib/growth-os/jobs";

/** Admin action queue: decisions waiting for a human. GET lists open items (snoozed items return when their time passes); POST resolves one. */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const now = new Date().toISOString();
  await g.db.from("admin_actions").update({ status: "open", snooze_until: null }).eq("status", "snoozed").lte("snooze_until", now);
  const { data } = await g.db.from("admin_actions").select("id, kind, title, why, severity, deep_link, status, created_at").eq("status", "open").order("created_at", { ascending: false }).limit(200);
  const order = { high: 0, normal: 1, low: 2 } as const;
  const items = (data ?? []).sort((a, b) => order[a.severity as keyof typeof order] - order[b.severity as keyof typeof order]);
  return Response.json({ items }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await adminOnly(request);
  if ("error" in g) return g.error;
  const b = (await request.json().catch(() => null)) as { id?: string; op?: string; days?: number; note?: string } | null;
  if (!b?.id || !/^[0-9a-f-]{36}$/.test(b.id) || !["done", "dismiss", "snooze"].includes(b.op ?? "")) return Response.json({ reason: "bad-request" }, { status: 400, headers: noStore });
  const patch =
    b.op === "snooze"
      ? { status: "snoozed", snooze_until: new Date(Date.now() + Math.max(1, Math.min(90, Math.round(Number(b.days) || 3))) * 86_400_000).toISOString() }
      : { status: b.op === "done" ? "done" : "dismissed", resolved_at: new Date().toISOString(), resolved_by: g.userId ?? "admin", resolution: (b.note ?? "").slice(0, 500) || null };
  const { error } = await g.db.from("admin_actions").update(patch).eq("id", b.id);
  if (error) return Response.json({ reason: "error" }, { status: 500, headers: noStore });
  await audit(g.db, g.userId ?? "admin", `action_${b.op}`, "admin_action", b.id);
  return Response.json({ ok: true }, { headers: noStore });
}
