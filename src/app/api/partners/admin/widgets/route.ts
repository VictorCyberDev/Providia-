import { z } from "zod";
import { isValidOrigin } from "@/domain/partners/widgets";
import { failure, json, readBody, requireAdmin } from "@/lib/partners/http";
import { call, partnersRpc } from "@/lib/partners/rpc";

/**
 * Admin (ADMIN_EMAILS) widget partner keys. A key is PUBLIC attribution plus limits: it grants no write and no extra read.
 * GET                                                  keys with their limits and 30-day load counts
 * POST { action: "create", label, origins?, ratePerMin?, dailyCap? }    issue a key (the database generates it)
 *      { action: "status", key, status }               active | suspended
 */
export const dynamic = "force-dynamic";

const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"), label: z.string().min(2).max(120),
    origins: z.array(z.string().max(300).refine(isValidOrigin, "must be an https origin: scheme://host[:port], no path or wildcard")).max(10).optional(),
    ratePerMin: z.number().int().min(1).max(600).optional(), dailyCap: z.number().int().min(1).max(5_000_000).optional(),
  }).strict(),
  z.object({ action: z.literal("status"), key: z.string().regex(/^pk_[a-z0-9]{12}$/), status: z.enum(["active", "suspended"]) }).strict(),
]);

export async function GET(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  try {
    return json({ ok: true, keys: await call(await partnersRpc(), "widget_key_admin_list", {}) });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const a = await requireAdmin(request);
  if ("error" in a) return a.error;
  const b = await readBody(request, body);
  if (!b.ok) return b.response;
  const d = b.data;
  try {
    const rpc = await partnersRpc();
    if (d.action === "create") {
      return json({ ok: true, ...(await call<{ key: string }>(rpc, "widget_key_create", { p_label: d.label, p_partner: null, p_origins: d.origins ?? [], p_rate: d.ratePerMin ?? 60, p_cap: d.dailyCap ?? 50_000, p_actor: a.admin.email })) }, 201);
    }
    const ok = await call<boolean>(rpc, "widget_key_set_status", { p_key: d.key, p_status: d.status, p_actor: a.admin.email });
    return json({ ok }, ok ? 200 : 404);
  } catch (e) {
    return failure(e);
  }
}
