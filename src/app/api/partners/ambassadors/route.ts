import { z } from "zod";
import { applyAsAmbassador, dashboardFor, overview, selfTransition } from "@/lib/partners/ambassadors";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";

/**
 * GET   /api/partners/ambassadors   own status, live campaigns, APPROVED resources, own links and the aggregate dashboard (active ambassadors only)
 * POST  /api/partners/ambassadors   apply { institution, country?, motivation? }
 * PATCH /api/partners/ambassadors   { status: "active" | "paused" }  the moves an ambassador may make on their own record
 * The ambassador is always the signed-in user. The dashboard is aggregate only, with counts under k hidden (src/domain/partners/ambassador.ts).
 */
export const dynamic = "force-dynamic";

const apply = z.object({ institution: z.string().min(2).max(160), country: z.string().max(2).optional(), motivation: z.string().max(800).optional() }).strict();
const patch = z.object({ status: z.enum(["active", "paused"]) }).strict();

export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    const rpc = await partnersRpc();
    const o = await overview(rpc, who.user.id);
    const dashboard = o.applied && (o.status === "active" || o.status === "paused") ? await dashboardFor(rpc, who.user.id) : null;
    const safe = { ...o };
    delete safe.ambassadorId; // the internal id is not needed by the browser
    return json({ ok: true, ...safe, dashboard });
  } catch (e) {
    return failure(e);
  }
}

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, apply);
  if (!b.ok) return b.response;
  try {
    const r = await applyAsAmbassador(await partnersRpc(), who.user.id, b.data);
    if (!r.ok) return json({ ok: false, error: r.error }, 422);
    return json({ ok: true, status: r.status, created: r.created }, r.created ? 201 : 200);
  } catch (e) {
    return failure(e);
  }
}

export async function PATCH(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const b = await readBody(request, patch);
  if (!b.ok) return b.response;
  try {
    const r = await selfTransition(await partnersRpc(), who.user.id, b.data.status);
    return r.ok ? json({ ok: true, status: r.status }) : json({ ok: false, error: r.error }, r.error === "not_found" ? 404 : 409);
  } catch (e) {
    return failure(e);
  }
}
