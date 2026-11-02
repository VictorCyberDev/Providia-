import { z } from "zod";
import { adminDb } from "@/lib/collector/db";
import { failure, json, readBody, requireUser } from "@/lib/partners/http";

export const dynamic = "force-dynamic";

const apply = z
  .object({
    name: z.string().min(2).max(200),
    platform: z.string().min(2).max(60),
    profileUrl: z.string().url().regex(/^https?:\/\//).max(300),
    country: z.string().regex(/^[A-Za-z]{2}$/).optional(),
    audienceSize: z.number().int().nonnegative().max(2_000_000_000).optional(),
    audienceEvidence: z.string().max(400).optional(),
    code: z.string().regex(/^[A-Za-z0-9]{4,24}$/),
  })
  .strict();

const transition = z.object({ status: z.enum(["active", "paused"]) }).strict();

type CreatorRow = {
  id: string;
  name: string;
  platform: string | null;
  profile_url: string | null;
  country: string | null;
  audience_size: number | null;
  audience_evidence: string | null;
  status: string;
  code: string | null;
  commission_bps: number;
  created_at: string;
};

async function creatorDashboard(db: ReturnType<typeof adminDb>, creator: CreatorRow) {
  let signups = 0;
  let paidReferrals = 0;

  if (creator.code) {
    const { data: attributed, error: attributionError } = await db
      .from("signup_attribution")
      .select("user_id")
      .eq("first_ref", creator.code)
      .limit(10_000);
    if (attributionError) throw attributionError;
    signups = attributed?.length ?? 0;

    const userIds = [...new Set((attributed ?? []).map((row) => row.user_id as string).filter(Boolean))];
    if (userIds.length) {
      const { data: paid, error: paidError } = await db
        .from("payments")
        .select("user_id")
        .eq("status", "success")
        .is("refunded_at", null)
        .in("user_id", userIds);
      if (paidError) throw paidError;
      paidReferrals = new Set((paid ?? []).map((row) => row.user_id as string)).size;
    }
  }

  const { data: commissionRows, error: commissionError } = await db
    .from("commission_ledger")
    .select("currency, amount_minor, state")
    .eq("partner_kind", "creator")
    .eq("partner_id", creator.id)
    .limit(10_000);
  if (commissionError) throw commissionError;

  const commissions: Record<string, { held: number; approved: number; paid: number }> = {};
  for (const row of commissionRows ?? []) {
    if (!row.currency || !["held", "approved", "paid"].includes(row.state as string)) continue;
    const currency = row.currency as string;
    const bucket = (commissions[currency] ??= { held: 0, approved: 0, paid: 0 });
    bucket[row.state as "held" | "approved" | "paid"] += Number(row.amount_minor) || 0;
  }

  return { signups, paidReferrals, commissions };
}

/**
 * GET   /api/partners/creators  own application/status and aggregate referral/commission results
 * POST  /api/partners/creators  apply once; every application requires admin review
 * PATCH /api/partners/creators  active creators may pause; paused creators may resume
 *
 * The browser never receives referred-user identities, payment references or payout operator data.
 */
export async function GET(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;

  try {
    const db = adminDb();
    const { data, error } = await db
      .from("creators")
      .select("id, name, platform, profile_url, country, audience_size, audience_evidence, status, code, commission_bps, created_at")
      .eq("user_id", who.user.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ ok: true, applied: false });

    const creator = data as CreatorRow;
    const dashboard = creator.status === "active" || creator.status === "paused" ? await creatorDashboard(db, creator) : null;
    return json({
      ok: true,
      applied: true,
      creator: {
        name: creator.name,
        platform: creator.platform,
        profileUrl: creator.profile_url,
        country: creator.country,
        audienceSize: creator.audience_size,
        audienceEvidence: creator.audience_evidence,
        status: creator.status,
        code: creator.code,
        commissionBps: creator.commission_bps,
        createdAt: creator.created_at,
      },
      dashboard,
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const body = await readBody(request, apply);
  if (!body.ok) return body.response;

  try {
    const db = adminDb();
    const { data: existing, error: existingError } = await db.from("creators").select("id").eq("user_id", who.user.id).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return json({ ok: false, error: "already_applied" }, 409);

    const code = body.data.code.toLowerCase();
    const { error } = await db.from("creators").insert({
      user_id: who.user.id,
      name: body.data.name.trim(),
      platform: body.data.platform.trim(),
      profile_url: body.data.profileUrl,
      country: body.data.country?.toUpperCase() ?? null,
      audience_size: body.data.audienceSize ?? null,
      audience_evidence: body.data.audienceEvidence?.trim() || null,
      status: "prospect",
      code,
      commission_bps: 0,
    });
    if (error) {
      if (error.code === "23505") return json({ ok: false, error: error.message.includes("code") ? "code_taken" : "already_applied" }, 409);
      throw error;
    }
    return json({ ok: true, status: "prospect" }, 201);
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request: Request) {
  const who = await requireUser(request);
  if ("error" in who) return who.error;
  const body = await readBody(request, transition);
  if (!body.ok) return body.response;

  try {
    const db = adminDb();
    const from = body.data.status === "paused" ? "active" : "paused";
    const { data, error } = await db
      .from("creators")
      .update({ status: body.data.status })
      .eq("user_id", who.user.id)
      .eq("status", from)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ ok: false, error: "bad_transition" }, 409);
    return json({ ok: true, status: body.data.status });
  } catch (error) {
    return failure(error);
  }
}
