import { z } from "zod";
import { after } from "next/server";
import { applicationReference } from "@/domain/partners/notifications";
import { processNow } from "@/lib/partners/notifications";
import { applyAsAmbassador, dashboardFor, overview, selfTransition } from "@/lib/partners/ambassadors";
import { adminDb } from "@/lib/collector/db";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";
import { partnersRpc } from "@/lib/partners/rpc";

/**
 * GET   /api/partners/ambassadors   own status, identity, live campaigns, approved resources, own links and aggregate dashboard
 * POST  /api/partners/ambassadors   submit a reviewed ambassador application
 * PATCH /api/partners/ambassadors   { status: "active" | "paused" } for allowed self-service moves
 */
export const dynamic = "force-dynamic";

const source = z
  .object({
    utm_source: z.string().max(120).optional(),
    utm_medium: z.string().max(120).optional(),
    utm_campaign: z.string().max(120).optional(),
    utm_content: z.string().max(120).optional(),
    ref: z.string().max(120).optional(),
  })
  .strict()
  .optional();

const apply = z
  .object({
    name: z.string().trim().min(2).max(160),
    email: z.string().trim().email().max(320),
    institution: z.string().min(2).max(160),
    country: z.string().max(80).optional(),
    role: z.string().min(2).max(80),
    program: z.string().max(160).optional(),
    profileUrl: z.union([z.string().url().max(500), z.literal("")]).optional(),
    primaryChannel: z.string().min(2).max(80),
    audienceSize: z.string().max(80).optional(),
    experience: z.string().min(20).max(1200),
    motivation: z.string().min(20).max(800),
    first30Days: z.string().min(20).max(1200),
    heardAbout: z.string().max(120).optional(),
    source,
  })
  .strict();

const patch = z.object({ status: z.enum(["active", "paused"]) }).strict();

export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  try {
    const rpc = await partnersRpc();
    const [o, profile] = await Promise.all([
      overview(rpc, who.user.id),
      adminDb().from("profiles").select("full_name").eq("id", who.user.id).maybeSingle(),
    ]);
    const dashboard = o.applied && (o.status === "active" || o.status === "paused") ? await dashboardFor(rpc, who.user.id) : null;
    const safe = { ...o };
    delete safe.ambassadorId;
    return json({ ok: true, ...safe, identity: { name: profile.data?.full_name ?? "", email: who.user.email ?? "" }, dashboard });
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
    // The obligation to email the owner and the applicant was written in the same transaction as the application (migration 0138).
    // This only makes it fast; the cron recovery worker sends anything this misses.
    if (r.created) after(() => processNow(r.ambassadorId));
    return json({ ok: true, status: r.status, created: r.created, reference: applicationReference(r.ambassadorId) }, r.created ? 201 : 200);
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
