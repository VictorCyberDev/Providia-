import { randomBytes } from "node:crypto";
import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { json, readBody, requireUser } from "@/lib/partners/http";
import { buildPassport, newSlug } from "@/domain/passport/passport";

/**
 * Opportunity Passport. POST creates a public-safe card from aggregates the signed-in browser computed from the user's own profile (the
 * matching engine runs on the device). The server re-validates and bounds everything and stores ONLY the safe payload: no email, no
 * full name, no institution, no documents. PATCH {slug, op:"shared"|"revoke"} records a share or withdraws the page.
 */
export const dynamic = "force-dynamic";

const create = z.object({ displayName: z.string().max(60).nullable(), readiness: z.number(), matches: z.number(), strongMatches: z.number(), closingSoon: z.number(), topCategory: z.string().max(60).nullable(), improvementArea: z.string().max(80).nullable() });
const patch = z.object({ slug: z.string().regex(/^[a-z0-9]{10,24}$/), op: z.enum(["shared", "revoke"]) });

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const parsed = await readBody(request, create, 2048);
  if (!parsed.ok) return parsed.response;
  const db = adminDb();
  const { count } = await db.from("viral_assets").select("*", { count: "exact", head: true }).eq("user_id", who.user.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 5) return json({ ok: false, error: "rate_limited" }, 429);
  const payload = buildPassport(parsed.data);
  const slug = newSlug((n) => randomBytes(n));
  const { data, error } = await db.from("viral_assets").insert({ user_id: who.user.id, kind: "opportunity_passport", slug, payload }).select("id").single();
  if (error || !data) return json({ ok: false, error: "unavailable" }, 500);
  await db.from("viral_events").insert({ asset_id: data.id, event: "created" });
  return json({ ok: true, slug, path: `/p/${slug}` });
}

export async function PATCH(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const parsed = await readBody(request, patch, 512);
  if (!parsed.ok) return parsed.response;
  const db = adminDb();
  const { data: a } = await db.from("viral_assets").select("id").eq("slug", parsed.data.slug).eq("user_id", who.user.id).maybeSingle();
  if (!a) return json({ ok: false, error: "not_found" }, 404);
  if (parsed.data.op === "revoke") await db.from("viral_assets").update({ revoked_at: new Date().toISOString() }).eq("id", a.id);
  else await db.from("viral_events").insert({ asset_id: a.id, event: "shared" });
  return json({ ok: true });
}
