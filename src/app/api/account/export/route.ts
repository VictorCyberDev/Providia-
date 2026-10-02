import { adminDb } from "@/lib/collector/db";
import { userClient, userFromRequest } from "@/lib/supabase/server";

/**
 * "Download my data": everything Providia holds on the server about the signed-in person
 * (account, profile and plan, synced app data, consents, referrals, AI usage, messages, document list).
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const who = await userFromRequest(request);
  if (!who?.token) return Response.json({ reason: "signed-out" }, { status: 401 });
  const sb = userClient(who.token);
  const uid = who.user.id;
  const [profile, state, consents, aiUsage, aiDrafts, deletion, referral, files] = await Promise.all([
    sb.from("profiles").select("*").eq("id", uid).maybeSingle(),
    sb.from("user_state").select("state, updated_at").eq("user_id", uid).maybeSingle(),
    sb.from("consents").select("*").eq("user_id", uid),
    sb.from("ai_usage").select("day, used").eq("user_id", uid),
    sb.from("ai_drafts").select("month, used").eq("user_id", uid),
    sb.from("account_deletions").select("requested_at, purge_after").eq("user_id", uid).maybeSingle(),
    sb.rpc("my_referral_progress"),
    sb.storage.from("vault").list(uid, { limit: 1000 }),
  ]);
  const messages = process.env.SUPABASE_SECRET_KEY ? await adminDb().from("inbox").select("kind, body, reference, created_at").eq("user_id", uid) : { data: [] };
  const u = who.user;
  const body = {
    exportedAt: new Date().toISOString(),
    about: "Everything Providia stores about you on its servers. Document files themselves are in your Vault; this lists them.",
    account: { id: u.id, email: u.email, createdAt: u.created_at, lastSignInAt: u.last_sign_in_at, signInMethods: (u.identities ?? []).map((i) => i.provider), name: u.user_metadata?.full_name ?? null },
    profile: profile.data,
    appData: state.data?.state ?? null,
    appDataUpdatedAt: state.data?.updated_at ?? null,
    consents: consents.data ?? [],
    referrals: referral.data ?? null,
    aiUsage: { daily: aiUsage.data ?? [], monthlyDrafts: aiDrafts.data ?? [] },
    messagesToProvidia: messages.data ?? [],
    deletion: deletion.data,
    vaultFiles: (files.data ?? []).map((f) => ({ name: f.name, size: f.metadata?.size ?? null, uploadedAt: f.created_at })),
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="providia-data-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "private, no-store" },
  });
}
