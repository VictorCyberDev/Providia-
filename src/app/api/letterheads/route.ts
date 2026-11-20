import { NG_LETTERHEADS } from "@/data/letterheads-ng";
import { GLOBAL_LETTERHEADS } from "@/data/letterheads-global";
import { GLOBAL_INSTITUTIONS } from "@/data/institutions-global";
import type { Letterhead } from "@/data/letterheads";
import { adminDb } from "@/lib/collector/db";
import { all } from "@/lib/letterheads-server";
import { planFromRequest } from "@/lib/plan-server";
import { SUPABASE_ON } from "@/lib/supabase/server";

/**
 * The official letterhead library, for Plus members and admins only.
 * GET: the library (team-added ones first). POST/DELETE: admins add, correct or remove a letterhead.
 * Without Supabase (local development and tests) the built-in library is returned to anyone.
 */
export const dynamic = "force-dynamic";
const json = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });


/** What Free accounts can browse: names, crests and colours only. The rest comes with a claim. */
const indexEntry = (l: Letterhead): Letterhead => ({
  id: l.id,
  institution: l.institution,
  shortName: l.shortName,
  country: l.country,
  region: l.region,
  kind: l.kind,
  crest: l.crest,
  colors: l.colors,
  addressLines: [],
  layout: "centered",
  source: "",
  updatedAt: l.updatedAt,
  sample: false,
  partial: true,
});

export async function GET(request: Request) {
  if (!SUPABASE_ON) return json(200, { letterheads: [...NG_LETTERHEADS, ...GLOBAL_LETTERHEADS] });
  const who = await planFromRequest(request);
  if (!who.signedIn) return json(401, { reason: "signed-out" });
  const list = await all();
  if (who.plus || who.admin) return json(200, { letterheads: list, plus: true });
  return json(200, { letterheads: list.map(indexEntry), plus: false });
}

export async function POST(request: Request) {
  const who = await planFromRequest(request);
  if (!who.admin) return json(403, { reason: "admin-only" });
  const lh = (await request.json().catch(() => null)) as Letterhead | null;
  if (!lh?.id || !lh.institution || !Array.isArray(lh.addressLines)) return json(400, { reason: "bad-request" });
  // Server-side permission gate: public ROR/website records are not permission to issue
  // university-branded stationery. Review and written authorization must precede publishing.
  if (lh.country !== "NG") {
    const institution = GLOBAL_INSTITUTIONS.find((x) =>
      x.country === lh.country && x.institution === lh.institution
    );
    if (!institution) return json(422, { reason: "unrecognized-international-institution" });
    const permission = lh.authorizationEvidenceUrl;
    let permissionValid = false;
    try {
      permissionValid = Boolean(permission && new URL(permission).protocol === "https:");
    } catch {
      permissionValid = false;
    }
    const reviewed = Boolean(lh.authorizationReviewedBy?.trim() &&
      /^\\d{4}-\\d{2}-\\d{2}$/.test(lh.authorizationReviewedAt ?? ""));
    if (lh.stationeryAuthorization !== "approved" || !permissionValid || !reviewed) {
      return json(422, { reason: "written-official-stationery-authorization-required" });
    }
    // Structured evidence gates cannot independently prove legal rights.
    // The admin publishing this record remains responsible for verifying the actual grant.
  }
  const { error } = await adminDb().from("letterheads_custom").upsert({ id: lh.id, record: { ...lh, sample: false }, updated_at: new Date().toISOString() });
  if (error) return json(500, { reason: "save-failed" });
  await adminDb().from("letterhead_requests").delete().eq("name_key", lh.institution.trim().toLowerCase());
  return json(200, { ok: true });
}

export async function DELETE(request: Request) {
  const who = await planFromRequest(request);
  if (!who.admin) return json(403, { reason: "admin-only" });
  const id = new URL(request.url).searchParams.get("id");
  if (!id) return json(400, { reason: "bad-request" });
  await adminDb().from("letterheads_custom").delete().eq("id", id);
  return json(200, { ok: true });
}
